// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Wots} from "./Wots.sol";

/// @title Soul Cats
/// @notice 3,333 agent NFTs on Elysium. 80% of every mint and all royalties fund the Bowl (compute treasury).
/// @dev Rolling reveal: cats are revealed in batches, seconds after they're minted. Traits are rolled
///      off-chain from traitSeed(id). Each batch uses a seed the revealer committed before those cats were
///      minted, mixed with the hash of the block that closed the batch, a block that didn't exist yet when
///      the cats were minted. So neither minters nor the team can know a cat's traits before it's minted,
///      and later ids stay unknowable after earlier ones are revealed. The revealer (a bot, or you by hand)
///      can run a reveal at any time.
///
///      Quantum lock: an owner can lock a cat to a hash-based (WOTS) public key from their cat phrase.
///      A locked cat only moves through quantumTransfer, which needs the owner's wallet AND a fresh
///      one-time signature from the phrase. Forging ECDSA alone (e.g. with a quantum computer) can't move it.
contract SoulCats is ERC721, ERC2981, Ownable2Step, ReentrancyGuard {
    uint256 public constant MAX_SUPPLY = 3333;
    uint256 public constant PRICE = 0.25 ether; // HYPE is Elysium's native gas token (18 decimals)
    uint256 public constant MAX_PER_TX = 5;
    uint256 public constant BOWL_BPS = 8000; // 80% of mint to the Bowl, rest to the build fund
    uint96 public constant ROYALTY_BPS = 500; // 5% ERC-2981 royalty, paid to the Bowl
    uint256 public constant BLOCKHASH_WINDOW = 256;

    address payable public immutable bowl;
    address payable public immutable buildFund;
    address public revealer;
    /// @notice Commitment to the seed of the next reveal batch: keccak256(abi.encode(seed)).
    bytes32 public seedCommit;

    uint256 public totalMinted;
    bool public mintOpen;
    bool public mintEnded;
    bool public metadataFrozen;
    string private _base;

    struct Batch {
        uint64 end; // last token id in the batch
        bytes32 seed; // keccak256(abi.encode(committedSeed, blockhash(closing block)))
    }

    Batch[] private _batches;
    /// @notice Every id up to this one has traits.
    uint256 public revealedUpTo;
    /// @notice Batch waiting for its reveal: ids up to pendingEnd, closed in pendingBlock (0 = none).
    uint256 public pendingEnd;
    uint256 public pendingBlock;

    uint8 public constant PQ_UNLOCK = 1;
    uint8 public constant PQ_MOVE = 2;
    /// @notice WOTS public key a cat is locked to; zero means unlocked.
    mapping(uint256 => bytes32) public pqKey;
    /// @notice Bumped after every signature, so each one-time key is used once.
    mapping(uint256 => uint256) public pqNonce;
    bool private _pqMoving;

    event MintOpenSet(bool open);
    event MintEnded(uint256 totalMinted);
    event Minted(address indexed to, uint256 firstId, uint256 qty, uint256 toBowl, uint256 toBuildFund);
    event RevealScheduled(uint256 indexed batch, uint256 end, uint256 closingBlock);
    event Revealed(uint256 indexed batch, uint256 firstId, uint256 lastId, bytes32 seed);
    event RevealerSet(address revealer);
    event BaseURISet(string baseURI);
    event MetadataFrozen();
    event QuantumLocked(uint256 indexed tokenId, bytes32 pk, uint256 nonce);
    event QuantumUnlocked(uint256 indexed tokenId, uint256 nonce);
    event QuantumMoved(uint256 indexed tokenId, address indexed from, address indexed to, bytes32 nextPk, uint256 nonce);

    error ZeroAddress();
    error MintClosed();
    error MintAlreadyEnded();
    error BadQuantity();
    error SoldOut();
    error WrongPayment();
    error TransferFailed();
    error NotRevealer();
    error RevealNotReady();
    error RevealExpired();
    error NothingToReveal();
    error RevealPending();
    error BadCommit();
    error BadSeed();
    error NotRevealed();
    error Frozen();
    error NotCatOwner();
    error CatLocked();
    error NotLocked();
    error AlreadyLocked();
    error BadPQKey();
    error BadPQSignature();

    constructor(
        address initialOwner,
        address payable bowl_,
        address payable buildFund_,
        address revealer_,
        bytes32 seedCommit_,
        string memory baseURI_
    ) ERC721("Soul Cats", "SOULCAT") Ownable(initialOwner) {
        if (bowl_ == address(0) || buildFund_ == address(0) || revealer_ == address(0)) revert ZeroAddress();
        bowl = bowl_;
        buildFund = buildFund_;
        revealer = revealer_;
        seedCommit = seedCommit_;
        _base = baseURI_;
        _setDefaultRoyalty(bowl_, ROYALTY_BPS);
    }

    // ---------------------------------------------------------------- mint

    function mint(uint256 qty) external payable nonReentrant {
        if (!mintOpen || mintEnded) revert MintClosed();
        if (qty == 0 || qty > MAX_PER_TX) revert BadQuantity();
        if (totalMinted + qty > MAX_SUPPLY) revert SoldOut();
        if (msg.value != PRICE * qty) revert WrongPayment();

        uint256 firstId = totalMinted + 1;
        totalMinted += qty;
        for (uint256 i; i < qty; ++i) {
            _safeMint(msg.sender, firstId + i);
        }

        uint256 toBowl = (msg.value * BOWL_BPS) / 10_000;
        uint256 toBuild = msg.value - toBowl;
        _pay(bowl, toBowl);
        _pay(buildFund, toBuild);
        emit Minted(msg.sender, firstId, qty, toBowl, toBuild);
    }

    // ---------------------------------------------------------------- reveal

    /// @notice Close a batch: every minted cat not yet revealed. Its traits will mix in this block's hash.
    ///         The revealer or the owner can call it at any time; a bot calls it right after each mint.
    function scheduleReveal() external {
        if (msg.sender != revealer && msg.sender != owner()) revert NotRevealer();
        if (totalMinted <= revealedUpTo) revert NothingToReveal();
        // a live pending batch can't be replaced (that would let anyone re-roll it); an expired one can
        if (pendingBlock != 0 && block.number <= pendingBlock + BLOCKHASH_WINDOW) revert RevealPending();
        pendingEnd = totalMinted;
        pendingBlock = block.number;
        emit RevealScheduled(_batches.length, pendingEnd, pendingBlock);
    }

    /// @notice Publish the committed seed for the pending batch (any later block, within ~256 blocks)
    ///         and commit to the seed of the next batch.
    function reveal(bytes32 seed, bytes32 nextCommit) external {
        if (msg.sender != revealer) revert NotRevealer();
        uint256 pb = pendingBlock;
        if (pb == 0 || block.number <= pb) revert RevealNotReady();
        bytes32 bh = blockhash(pb);
        if (bh == bytes32(0)) revert RevealExpired();
        if (keccak256(abi.encode(seed)) != seedCommit) revert BadSeed();
        uint256 end = pendingEnd;
        if (nextCommit == bytes32(0) && end < MAX_SUPPLY) revert BadCommit();
        bytes32 batchSeed = keccak256(abi.encode(seed, bh));
        uint256 first = revealedUpTo + 1;
        _batches.push(Batch(uint64(end), batchSeed));
        revealedUpTo = end;
        seedCommit = nextCommit;
        pendingBlock = 0;
        pendingEnd = 0;
        emit Revealed(_batches.length - 1, first, end, batchSeed);
    }

    function batchCount() external view returns (uint256) {
        return _batches.length;
    }

    /// @notice Batch i covers ids firstId..lastId.
    function batchAt(uint256 i) external view returns (uint256 firstId, uint256 lastId, bytes32 seed) {
        Batch memory b = _batches[i];
        return (i == 0 ? 1 : uint256(_batches[i - 1].end) + 1, b.end, b.seed);
    }

    /// @notice Per-token seed the off-chain generator rolls traits from.
    function traitSeed(uint256 tokenId) external view returns (bytes32) {
        if (tokenId == 0 || tokenId > revealedUpTo) revert NotRevealed();
        uint256 lo;
        uint256 hi = _batches.length - 1;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            if (_batches[mid].end < tokenId) lo = mid + 1;
            else hi = mid;
        }
        return keccak256(abi.encode(_batches[lo].seed, tokenId));
    }

    // ---------------------------------------------------------------- quantum lock

    /// @notice Lock your cat to the WOTS key for its current nonce (computed from your cat phrase in the app).
    /// @dev Can't be checked here: confirm the phrase in the app before locking, or the cat can never move again.
    function quantumLock(uint256 tokenId, bytes32 pk) external {
        if (_requireOwned(tokenId) != msg.sender) revert NotCatOwner();
        if (pqKey[tokenId] != bytes32(0)) revert AlreadyLocked();
        if (pk == bytes32(0)) revert BadPQKey();
        pqKey[tokenId] = pk;
        emit QuantumLocked(tokenId, pk, pqNonce[tokenId]);
    }

    /// @notice Back to a normal ERC-721. Needs the owner's wallet and a signature from the phrase.
    function quantumUnlock(uint256 tokenId, bytes32[67] calldata sig) external {
        uint256 nonce = _spendKey(tokenId, PQ_UNLOCK, address(0), bytes32(0), sig);
        pqKey[tokenId] = bytes32(0);
        emit QuantumUnlocked(tokenId, nonce);
    }

    /// @notice Move a locked cat. It arrives locked to nextPk, or unlocked if nextPk is zero.
    function quantumTransfer(uint256 tokenId, address to, bytes32 nextPk, bytes32[67] calldata sig) external nonReentrant {
        address from = _ownerOf(tokenId);
        uint256 nonce = _spendKey(tokenId, PQ_MOVE, to, nextPk, sig);
        _pqMoving = true;
        _transfer(from, to, tokenId);
        _pqMoving = false;
        pqKey[tokenId] = nextPk;
        emit QuantumMoved(tokenId, from, to, nextPk, nonce);
    }

    /// @notice Tag the next signature for this cat must use (one per nonce).
    function pqKeyTag(uint256 tokenId) public view returns (bytes32) {
        return Wots.keyTag(block.chainid, address(this), tokenId, pqNonce[tokenId]);
    }

    /// @notice Message the next signature for this cat must sign.
    function pqDigest(uint256 tokenId, uint8 action, address to, bytes32 nextPk) public view returns (bytes32) {
        return Wots.digest(block.chainid, address(this), tokenId, pqNonce[tokenId], action, to, nextPk);
    }

    function _spendKey(uint256 tokenId, uint8 action, address to, bytes32 nextPk, bytes32[67] calldata sig)
        private
        returns (uint256 nonce)
    {
        if (_requireOwned(tokenId) != msg.sender) revert NotCatOwner();
        bytes32 pk = pqKey[tokenId];
        if (pk == bytes32(0)) revert NotLocked();
        if (Wots.recover(pqKeyTag(tokenId), pqDigest(tokenId, action, to, nextPk), sig) != pk) revert BadPQSignature();
        nonce = pqNonce[tokenId]++;
    }

    // ---------------------------------------------------------------- admin (the Safe)

    function setMintOpen(bool open) external onlyOwner {
        if (mintEnded) revert MintAlreadyEnded();
        mintOpen = open;
        emit MintOpenSet(open);
    }

    /// @notice Close mint for good before sell-out.
    function endMint() external onlyOwner {
        if (mintEnded) revert MintAlreadyEnded();
        mintEnded = true;
        mintOpen = false;
        emit MintEnded(totalMinted);
    }

    /// @notice Rotate the revealer (e.g. a new bot key). It can only publish seeds that were already committed.
    function setRevealer(address revealer_) external onlyOwner {
        if (revealer_ == address(0)) revert ZeroAddress();
        revealer = revealer_;
        emit RevealerSet(revealer_);
    }

    function setBaseURI(string calldata baseURI_) external onlyOwner {
        if (metadataFrozen) revert Frozen();
        _base = baseURI_;
        emit BaseURISet(baseURI_);
    }

    function freezeMetadata() external onlyOwner {
        metadataFrozen = true;
        emit MetadataFrozen();
    }

    // ---------------------------------------------------------------- internals

    function _pay(address payable to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @dev Locked cats can't use transferFrom / safeTransferFrom (or marketplaces). Only quantumTransfer moves them.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        if (!_pqMoving && pqKey[tokenId] != bytes32(0)) revert CatLocked();
        return super._update(to, tokenId, auth);
    }

    function _baseURI() internal view override returns (string memory) {
        return _base;
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC2981) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
