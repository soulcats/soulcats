// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @title The Bowl
/// @notice Compute treasury for Soul Cats. Receives HYPE from mints, royalties and $SOULCATS creator fees.
///         Once per epoch the keeper posts allowances and pays one capped budget to the compute wallet.
/// @dev The keeper can only post epochs. Changing the keeper or compute wallet waits 2 days.
///      The owner can withdraw any amount at any time with withdraw(); every withdrawal emits Withdrawn,
///      so it is public on-chain the moment it happens.
contract Bowl is Ownable2Step, ReentrancyGuard {
    uint256 public constant MIN_EPOCH_GAP = 55 minutes;
    uint256 public constant ROLE_TIMELOCK = 2 days;
    uint256 public constant MAX_EPOCH_BPS_CEILING = 1000; // never more than 10% of the balance per epoch

    uint256 public immutable maxEpochBps;

    address public keeper;
    address payable public computeWallet;
    bool public paused;

    struct Epoch {
        uint64 postedAt;
        uint256 budget;
        bytes32 allowanceRoot; // Merkle root of (tokenId, allowance) for this epoch
        bytes32 receiptRoot; // hash of the previous epoch's metered usage receipts
    }

    struct Pending {
        address value;
        uint64 eta;
    }

    mapping(uint256 => Epoch) public epochs;
    uint256 public currentEpoch;
    uint256 public totalPaid;

    Pending public pendingKeeper;
    Pending public pendingComputeWallet;

    event Received(address indexed from, uint256 amount);
    event EpochPosted(uint256 indexed epoch, uint256 budget, bytes32 allowanceRoot, bytes32 receiptRoot);
    event PausedSet(bool paused);
    event KeeperProposed(address keeper, uint64 eta);
    event KeeperSet(address keeper);
    event ComputeWalletProposed(address wallet, uint64 eta);
    event ComputeWalletSet(address wallet);
    event Withdrawn(address indexed to, uint256 amount);

    error ZeroAddress();
    error BadBps();
    error NotKeeper();
    error IsPaused();
    error BadEpoch();
    error TooSoon();
    error OverCap();
    error NothingPending();
    error TimelockActive();
    error TransferFailed();
    error InsufficientBalance();

    constructor(address initialOwner, address keeper_, address payable computeWallet_, uint256 maxEpochBps_)
        Ownable(initialOwner)
    {
        if (keeper_ == address(0) || computeWallet_ == address(0)) revert ZeroAddress();
        if (maxEpochBps_ == 0 || maxEpochBps_ > MAX_EPOCH_BPS_CEILING) revert BadBps();
        keeper = keeper_;
        computeWallet = computeWallet_;
        maxEpochBps = maxEpochBps_;
    }

    receive() external payable {
        emit Received(msg.sender, msg.value);
    }

    // ---------------------------------------------------------------- epochs

    function maxEpochBudget() public view returns (uint256) {
        return (address(this).balance * maxEpochBps) / 10_000;
    }

    /// @notice Keeper posts the next epoch and pays its budget to the compute wallet in the same call.
    function postEpoch(uint256 epoch, uint256 budget, bytes32 allowanceRoot, bytes32 receiptRoot)
        external
        nonReentrant
    {
        if (msg.sender != keeper) revert NotKeeper();
        if (paused) revert IsPaused();
        if (epoch != currentEpoch + 1) revert BadEpoch();
        if (currentEpoch != 0 && block.timestamp < epochs[currentEpoch].postedAt + MIN_EPOCH_GAP) revert TooSoon();
        if (budget > maxEpochBudget()) revert OverCap();

        currentEpoch = epoch;
        epochs[epoch] = Epoch(uint64(block.timestamp), budget, allowanceRoot, receiptRoot);
        totalPaid += budget;
        _pay(computeWallet, budget);
        emit EpochPosted(epoch, budget, allowanceRoot, receiptRoot);
    }

    /// @notice Anyone can check a cat's allowance for an epoch against the posted root.
    /// @dev Leaves follow OpenZeppelin's StandardMerkleTree: keccak256(bytes.concat(keccak256(abi.encode(tokenId, amount)))).
    function verifyAllowance(uint256 epoch, uint256 tokenId, uint256 amount, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(tokenId, amount))));
        return MerkleProof.verify(proof, epochs[epoch].allowanceRoot, leaf);
    }

    // ---------------------------------------------------------------- admin (the Safe)

    function setPaused(bool p) external onlyOwner {
        paused = p;
        emit PausedSet(p);
    }

    function proposeKeeper(address k) external onlyOwner {
        if (k == address(0)) revert ZeroAddress();
        uint64 eta = uint64(block.timestamp + ROLE_TIMELOCK);
        pendingKeeper = Pending(k, eta);
        emit KeeperProposed(k, eta);
    }

    function executeKeeper() external onlyOwner {
        Pending memory p = pendingKeeper;
        if (p.value == address(0)) revert NothingPending();
        if (block.timestamp < p.eta) revert TimelockActive();
        keeper = p.value;
        delete pendingKeeper;
        emit KeeperSet(p.value);
    }

    function proposeComputeWallet(address payable w) external onlyOwner {
        if (w == address(0)) revert ZeroAddress();
        uint64 eta = uint64(block.timestamp + ROLE_TIMELOCK);
        pendingComputeWallet = Pending(w, eta);
        emit ComputeWalletProposed(w, eta);
    }

    function executeComputeWallet() external onlyOwner {
        Pending memory p = pendingComputeWallet;
        if (p.value == address(0)) revert NothingPending();
        if (block.timestamp < p.eta) revert TimelockActive();
        computeWallet = payable(p.value);
        delete pendingComputeWallet;
        emit ComputeWalletSet(p.value);
    }

    /// @notice Owner override: send any amount of the treasury to any address, at any time (paused or not).
    /// @param amount Wei to send; pass type(uint256).max to send the whole balance.
    function withdraw(address payable to, uint256 amount) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 bal = address(this).balance;
        if (amount == type(uint256).max) amount = bal;
        if (amount > bal) revert InsufficientBalance();
        _pay(to, amount);
        emit Withdrawn(to, amount);
    }

    function _pay(address payable to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
