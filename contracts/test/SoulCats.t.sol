// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {SoulCats} from "../src/SoulCats.sol";
import {Bowl} from "../src/Bowl.sol";

contract SoulCatsTest is Test {
    SoulCats soulcats;
    address safe = makeAddr("safe");
    address payable bowl = payable(makeAddr("bowl"));
    address payable build = payable(makeAddr("build"));
    address revealer = makeAddr("revealer");
    address alice = makeAddr("alice");
    bytes32 seed = keccak256("soulcats secret seed");
    string constant BASE = "https://api.example.xyz/soulcats/";

    function setUp() public {
        soulcats = new SoulCats(safe, bowl, build, revealer, keccak256(abi.encode(seed)), BASE);
        vm.prank(safe);
        soulcats.setMintOpen(true);
        vm.deal(alice, 1000 ether);
    }

    function _mintAll() internal {
        vm.startPrank(alice);
        uint256 left = soulcats.MAX_SUPPLY();
        while (left > 0) {
            uint256 q = left >= 5 ? 5 : left;
            soulcats.mint{value: q * 0.25 ether}(q);
            left -= q;
        }
        vm.stopPrank();
    }

    // ------------------------------------------------------------ mint

    function test_MintSplitsPayment() public {
        vm.prank(alice);
        soulcats.mint{value: 0.5 ether}(2);
        assertEq(bowl.balance, 0.4 ether);
        assertEq(build.balance, 0.1 ether);
        assertEq(soulcats.ownerOf(1), alice);
        assertEq(soulcats.ownerOf(2), alice);
        assertEq(soulcats.totalMinted(), 2);
    }

    function test_MintFundsRealBowl() public {
        Bowl realBowl = new Bowl(safe, makeAddr("keeper"), payable(makeAddr("compute")), 500);
        SoulCats s = new SoulCats(safe, payable(address(realBowl)), build, revealer, keccak256(abi.encode(seed)), BASE);
        vm.prank(safe);
        s.setMintOpen(true);
        vm.prank(alice);
        s.mint{value: 1.25 ether}(5);
        assertEq(address(realBowl).balance, 1 ether);
    }

    function test_RevertWhen_WrongPayment() public {
        vm.prank(alice);
        vm.expectRevert(SoulCats.WrongPayment.selector);
        soulcats.mint{value: 0.2 ether}(1);
    }

    function test_RevertWhen_BadQuantity() public {
        vm.startPrank(alice);
        vm.expectRevert(SoulCats.BadQuantity.selector);
        soulcats.mint{value: 1.5 ether}(6);
        vm.expectRevert(SoulCats.BadQuantity.selector);
        soulcats.mint{value: 0}(0);
        vm.stopPrank();
    }

    function test_RevertWhen_MintClosed() public {
        vm.prank(safe);
        soulcats.setMintOpen(false);
        vm.prank(alice);
        vm.expectRevert(SoulCats.MintClosed.selector);
        soulcats.mint{value: 0.25 ether}(1);
    }

    function test_RevertWhen_SoldOut() public {
        _mintAll();
        assertEq(soulcats.totalMinted(), 3333);
        vm.prank(alice);
        vm.expectRevert(SoulCats.SoldOut.selector);
        soulcats.mint{value: 0.25 ether}(1);
    }

    function test_RevertWhen_NotOwnerAdmin() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        soulcats.setMintOpen(false);
    }

    // ------------------------------------------------------------ royalties + metadata

    function test_RoyaltiesGoToBowl() public view {
        (address receiver, uint256 amount) = soulcats.royaltyInfo(1, 1 ether);
        assertEq(receiver, bowl);
        assertEq(amount, 0.05 ether);
    }

    function test_SupportsInterfaces() public view {
        assertTrue(soulcats.supportsInterface(0x80ac58cd)); // ERC-721
        assertTrue(soulcats.supportsInterface(0x2a55205a)); // ERC-2981
    }

    function test_TokenURIAndFreeze() public {
        vm.prank(alice);
        soulcats.mint{value: 0.25 ether}(1);
        assertEq(soulcats.tokenURI(1), string.concat(BASE, "1"));

        vm.startPrank(safe);
        soulcats.setBaseURI("ipfs://cid/");
        assertEq(soulcats.tokenURI(1), "ipfs://cid/1");
        soulcats.freezeMetadata();
        vm.expectRevert(SoulCats.Frozen.selector);
        soulcats.setBaseURI("https://other/");
        vm.stopPrank();
    }

    // ------------------------------------------------------------ rolling reveal
    // seed_n = keccak256(abi.encode(master, n)); the contract stores commit(seed_n) for the next batch.

    function _seedN(uint256 n) internal view returns (bytes32) {
        return keccak256(abi.encode(seed, n));
    }

    function _commit(bytes32 s_) internal pure returns (bytes32) {
        return keccak256(abi.encode(s_));
    }

    function _fresh() internal returns (SoulCats q) {
        q = new SoulCats(safe, bowl, build, revealer, _commit(_seedN(0)), BASE);
        vm.prank(safe);
        q.setMintOpen(true);
    }

    function _mint(SoulCats q, uint256 n) internal {
        vm.prank(alice);
        q.mint{value: n * 0.25 ether}(n);
    }

    /// Close the pending batch, move one block, publish seed_n with a known blockhash.
    function _reveal(SoulCats q, uint256 n, bytes32 bh) internal returns (bytes32 batchSeed) {
        vm.prank(revealer);
        q.scheduleReveal();
        uint256 pb = q.pendingBlock();
        vm.roll(pb + 1);
        vm.setBlockhash(pb, bh);
        vm.prank(revealer);
        q.reveal(_seedN(n), _commit(_seedN(n + 1)));
        batchSeed = keccak256(abi.encode(_seedN(n), bh));
    }

    function test_RevealRightAfterMint() public {
        SoulCats q = _fresh();
        _mint(q, 3);
        bytes32 bs = _reveal(q, 0, bytes32(uint256(0xabc)));
        assertEq(q.revealedUpTo(), 3);
        assertEq(q.batchCount(), 1);
        assertEq(q.traitSeed(2), keccak256(abi.encode(bs, uint256(2))));
        assertEq(q.seedCommit(), _commit(_seedN(1)));
        assertEq(q.pendingBlock(), 0);
    }

    function test_BatchesRollAndLookupFindsTheRightOne() public {
        SoulCats q = _fresh();
        _mint(q, 2);
        bytes32 b0 = _reveal(q, 0, bytes32(uint256(1)));
        _mint(q, 5);
        _mint(q, 1);
        bytes32 b1 = _reveal(q, 1, bytes32(uint256(2)));
        _mint(q, 4);
        bytes32 b2 = _reveal(q, 2, bytes32(uint256(3)));
        assertEq(q.revealedUpTo(), 12);
        assertEq(q.traitSeed(1), keccak256(abi.encode(b0, uint256(1))));
        assertEq(q.traitSeed(2), keccak256(abi.encode(b0, uint256(2))));
        assertEq(q.traitSeed(3), keccak256(abi.encode(b1, uint256(3))));
        assertEq(q.traitSeed(8), keccak256(abi.encode(b1, uint256(8))));
        assertEq(q.traitSeed(9), keccak256(abi.encode(b2, uint256(9))));
        assertEq(q.traitSeed(12), keccak256(abi.encode(b2, uint256(12))));
        (uint256 first, uint256 last, bytes32 bs) = q.batchAt(1);
        assertEq(first, 3);
        assertEq(last, 8);
        assertEq(bs, b1);
    }

    function test_MintsAfterScheduleGoToTheNextBatch() public {
        SoulCats q = _fresh();
        _mint(q, 2);
        vm.prank(revealer);
        q.scheduleReveal();
        _mint(q, 3); // same block, after the batch closed
        uint256 pb = q.pendingBlock();
        vm.roll(pb + 1);
        vm.setBlockhash(pb, bytes32(uint256(7)));
        vm.prank(revealer);
        q.reveal(_seedN(0), _commit(_seedN(1)));
        assertEq(q.revealedUpTo(), 2);
        vm.expectRevert(SoulCats.NotRevealed.selector);
        q.traitSeed(3);
    }

    function test_OwnerCanScheduleManually() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(safe);
        q.scheduleReveal();
        assertEq(q.pendingEnd(), 1);
    }

    function test_RevertWhen_ScheduleByStranger() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(alice);
        vm.expectRevert(SoulCats.NotRevealer.selector);
        q.scheduleReveal();
    }

    function test_RevertWhen_NothingToReveal() public {
        SoulCats q = _fresh();
        vm.prank(revealer);
        vm.expectRevert(SoulCats.NothingToReveal.selector);
        q.scheduleReveal();
    }

    function test_RevertWhen_RevealSameBlock() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.startPrank(revealer);
        q.scheduleReveal();
        vm.expectRevert(SoulCats.RevealNotReady.selector);
        q.reveal(_seedN(0), _commit(_seedN(1)));
        vm.stopPrank();
    }

    function test_RevertWhen_RevealBadSeed() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(revealer);
        q.scheduleReveal();
        vm.roll(block.number + 1);
        vm.setBlockhash(q.pendingBlock(), bytes32(uint256(9)));
        vm.prank(revealer);
        vm.expectRevert(SoulCats.BadSeed.selector);
        q.reveal(keccak256("wrong"), _commit(_seedN(1)));
    }

    function test_RevertWhen_RevealWithoutNextCommit() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(revealer);
        q.scheduleReveal();
        vm.roll(block.number + 1);
        vm.setBlockhash(q.pendingBlock(), bytes32(uint256(9)));
        vm.prank(revealer);
        vm.expectRevert(SoulCats.BadCommit.selector);
        q.reveal(_seedN(0), bytes32(0));
    }

    function test_RevertWhen_RevealNotRevealer() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(revealer);
        q.scheduleReveal();
        vm.roll(block.number + 1);
        vm.prank(safe); // even the owner can't publish seeds
        vm.expectRevert(SoulCats.NotRevealer.selector);
        q.reveal(_seedN(0), _commit(_seedN(1)));
    }

    /// A live pending batch can't be re-closed (no re-rolling); an expired one can.
    function test_PendingBatchCantBeReplacedUntilExpired() public {
        SoulCats q = _fresh();
        _mint(q, 1);
        vm.prank(revealer);
        q.scheduleReveal();
        uint256 pb = q.pendingBlock();
        vm.roll(pb + 10);
        vm.prank(revealer);
        vm.expectRevert(SoulCats.RevealPending.selector);
        q.scheduleReveal();

        vm.roll(pb + 300);
        vm.prank(revealer);
        vm.expectRevert(SoulCats.RevealExpired.selector);
        q.reveal(_seedN(0), _commit(_seedN(1)));
        vm.prank(revealer);
        q.scheduleReveal();
        assertEq(q.pendingBlock(), block.number);
    }

    function test_RevertWhen_TraitSeedBeforeReveal() public {
        vm.prank(alice);
        soulcats.mint{value: 0.25 ether}(1);
        vm.expectRevert(SoulCats.NotRevealed.selector);
        soulcats.traitSeed(1);
    }

    function test_SetRevealer() public {
        address bot = makeAddr("bot");
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        soulcats.setRevealer(bot);
        vm.prank(safe);
        soulcats.setRevealer(bot);
        assertEq(soulcats.revealer(), bot);
    }

    function test_LastBatchCanCommitZero() public {
        SoulCats q = _fresh();
        vm.startPrank(alice);
        uint256 left = q.MAX_SUPPLY();
        while (left > 0) {
            uint256 n = left >= 5 ? 5 : left;
            q.mint{value: n * 0.25 ether}(n);
            left -= n;
        }
        vm.stopPrank();
        vm.prank(revealer);
        q.scheduleReveal();
        vm.roll(block.number + 1);
        vm.setBlockhash(q.pendingBlock(), bytes32(uint256(9)));
        vm.prank(revealer);
        q.reveal(_seedN(0), bytes32(0));
        assertEq(q.revealedUpTo(), 3333);
    }

    function test_EndMintLocks() public {
        vm.prank(alice);
        soulcats.mint{value: 0.75 ether}(3);
        vm.startPrank(safe);
        soulcats.endMint();
        assertFalse(soulcats.mintOpen());
        vm.expectRevert(SoulCats.MintAlreadyEnded.selector);
        soulcats.setMintOpen(true);
        vm.stopPrank();
    }
}
