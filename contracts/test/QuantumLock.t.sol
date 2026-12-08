// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {SoulCats} from "../src/SoulCats.sol";
import {Wots} from "../src/Wots.sol";

/// @dev Test-only WOTS signer: the same math as app/public/pq.js, in Solidity.
library Signer {
    function _sk(bytes32 seed, bytes32 tag, uint256 i) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(seed, tag, uint8(i)));
    }

    function _chain(bytes32 tag, uint256 i, bytes32 x, uint256 from, uint256 to) private pure returns (bytes32) {
        for (uint256 j = from; j < to; ++j) x = keccak256(abi.encodePacked(tag, uint8(i), uint8(j), x));
        return x;
    }

    function publicKey(bytes32 seed, bytes32 tag) internal pure returns (bytes32) {
        bytes memory ends;
        for (uint256 i; i < 67; ++i) ends = abi.encodePacked(ends, _chain(tag, i, _sk(seed, tag, i), 0, 15));
        return keccak256(ends);
    }

    function sign(bytes32 seed, bytes32 tag, bytes32 m) internal pure returns (bytes32[67] memory sig) {
        uint8[67] memory d = Wots.digits(m);
        for (uint256 i; i < 67; ++i) sig[i] = _chain(tag, i, _sk(seed, tag, i), 0, d[i]);
    }
}

/// @dev Exposes the library so vectors from pq.js can be checked against it.
contract WotsHarness {
    function recover(bytes32 tag, bytes32 m, bytes32[67] calldata sig) external pure returns (bytes32) {
        return Wots.recover(tag, m, sig);
    }

    function keyTag(uint256 c, address t, uint256 id, uint256 n) external pure returns (bytes32) {
        return Wots.keyTag(c, t, id, n);
    }

    function digest(uint256 c, address t, uint256 id, uint256 n, uint8 a, address to, bytes32 nx)
        external
        pure
        returns (bytes32)
    {
        return Wots.digest(c, t, id, n, a, to, nx);
    }
}

contract QuantumLockTest is Test {
    SoulCats soulcats;
    WotsHarness h;
    address safe = makeAddr("safe");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    bytes32 phrase = keccak256("qcats test seed");
    bytes32 thief = keccak256("not the phrase");

    function setUp() public {
        h = new WotsHarness();
        soulcats = new SoulCats(
            safe,
            payable(makeAddr("bowl")),
            payable(makeAddr("build")),
            makeAddr("revealer"),
            keccak256(abi.encode(bytes32(uint256(1)))),
            "x/"
        );
        vm.prank(safe);
        soulcats.setMintOpen(true);
        vm.deal(alice, 10 ether);
        vm.prank(alice);
        soulcats.mint{value: 0.5 ether}(2);
    }

    // ------------------------------------------------------------ helpers

    function _pk(uint256 id) internal view returns (bytes32) {
        return Signer.publicKey(phrase, soulcats.pqKeyTag(id));
    }

    function _nextPk(uint256 id) internal view returns (bytes32) {
        return Signer.publicKey(phrase, Wots.keyTag(block.chainid, address(soulcats), id, soulcats.pqNonce(id) + 1));
    }

    function _sig(bytes32 seed, uint256 id, uint8 action, address to, bytes32 nextPk) internal view returns (bytes32[67] memory) {
        return Signer.sign(seed, soulcats.pqKeyTag(id), soulcats.pqDigest(id, action, to, nextPk));
    }

    function _lock(uint256 id) internal {
        bytes32 pk = _pk(id); // compute first: the view call inside would use up the prank
        vm.prank(alice);
        soulcats.quantumLock(id, pk);
    }

    // ------------------------------------------------------------ vectors from app/public/pq.js

    function test_MatchesJsVector() public view {
        address target = address(0xCa7);
        bytes32 tag = h.keyTag(31337, target, 7, 0);
        assertEq(tag, 0x3bfd89407ef5852a25648d785bb9917887101e6914646d79be166efb7c74ce3e);
        assertEq(Signer.publicKey(phrase, tag), 0x90f8b8dea991e7d2b552fa14d801d048be31f654929f342948f7bc96c9b50fe5);
        bytes32 nextPk = Signer.publicKey(phrase, h.keyTag(31337, target, 7, 1));
        assertEq(nextPk, 0x91afa5f6ab7c75b596664ec0ac94ea471a876f349fb8e120c2a5a12806cd4f00);
        bytes32 m = h.digest(31337, target, 7, 0, 2, address(0xbEEF), nextPk);
        assertEq(m, 0xf62e1bcc65fc5b488685f743e679c6f9ca276a40eb37c74ec23558511f05597f);
        bytes32[67] memory sig = Signer.sign(phrase, tag, m);
        assertEq(sig[0], 0x35ba5f78e4cd83035864e6c8ee4886b17847f0e9aecfd7aa50f8b86964bd352f);
        assertEq(sig[66], 0x02dc342062beb859dff73dccf26c3e55df8911b844353c04cea124276a48385c);
        assertEq(h.recover(tag, m, sig), 0x90f8b8dea991e7d2b552fa14d801d048be31f654929f342948f7bc96c9b50fe5);
    }

    function testFuzz_RecoverRoundTrip(bytes32 seed, bytes32 tag, bytes32 m) public view {
        assertEq(h.recover(tag, m, Signer.sign(seed, tag, m)), Signer.publicKey(seed, tag));
    }

    function testFuzz_RecoverRejectsOtherMessage(bytes32 m1, bytes32 m2) public view {
        vm.assume(m1 != m2);
        bytes32 tag = keccak256("t");
        assertTrue(h.recover(tag, m2, Signer.sign(phrase, tag, m1)) != Signer.publicKey(phrase, tag));
    }

    // ------------------------------------------------------------ lock

    function test_LockBlocksNormalTransfers() public {
        _lock(1);
        assertEq(soulcats.pqKey(1), _pk(1));
        vm.startPrank(alice);
        vm.expectRevert(SoulCats.CatLocked.selector);
        soulcats.transferFrom(alice, bob, 1);
        vm.expectRevert(SoulCats.CatLocked.selector);
        soulcats.safeTransferFrom(alice, bob, 1);
        soulcats.transferFrom(alice, bob, 2); // the unlocked cat still moves
        vm.stopPrank();
        assertEq(soulcats.ownerOf(2), bob);
    }

    function test_LockedCatBlocksApprovedOperators() public {
        vm.prank(alice);
        soulcats.setApprovalForAll(bob, true);
        _lock(1);
        vm.prank(bob);
        vm.expectRevert(SoulCats.CatLocked.selector);
        soulcats.transferFrom(alice, bob, 1);
    }

    function test_RevertWhen_LockNotOwner() public {
        bytes32 pk = _pk(1);
        vm.prank(bob);
        vm.expectRevert(SoulCats.NotCatOwner.selector);
        soulcats.quantumLock(1, pk);
    }

    function test_RevertWhen_LockTwiceOrZero() public {
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQKey.selector);
        soulcats.quantumLock(1, bytes32(0));
        _lock(1);
        bytes32 pk = _pk(1);
        vm.prank(alice);
        vm.expectRevert(SoulCats.AlreadyLocked.selector);
        soulcats.quantumLock(1, pk);
    }

    // ------------------------------------------------------------ unlock

    function test_Unlock() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        soulcats.quantumUnlock(1, sig);
        assertEq(soulcats.pqKey(1), bytes32(0));
        assertEq(soulcats.pqNonce(1), 1);
        vm.prank(alice);
        soulcats.transferFrom(alice, bob, 1);
        assertEq(soulcats.ownerOf(1), bob);
    }

    function test_RevertWhen_UnlockWithWrongPhrase() public {
        _lock(1);
        bytes32[67] memory sig = _sig(thief, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQSignature.selector);
        soulcats.quantumUnlock(1, sig);
    }

    /// The point of the lock: a valid phrase signature is useless without the owner's wallet, and vice versa.
    function test_RevertWhen_UnlockFromOtherWallet() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(bob);
        vm.expectRevert(SoulCats.NotCatOwner.selector);
        soulcats.quantumUnlock(1, sig);
    }

    function test_RevertWhen_UnlockNotLocked() public {
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        vm.expectRevert(SoulCats.NotLocked.selector);
        soulcats.quantumUnlock(1, sig);
    }

    function test_RevertWhen_SignatureReplayed() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        soulcats.quantumUnlock(1, sig);
        _lock(1); // relocks under nonce 1
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQSignature.selector);
        soulcats.quantumUnlock(1, sig);
    }

    function test_RevertWhen_SignatureForOtherCat() public {
        _lock(1);
        _lock(2);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQSignature.selector);
        soulcats.quantumUnlock(2, sig);
    }

    // ------------------------------------------------------------ move

    function test_MoveStaysLocked() public {
        _lock(1);
        bytes32 nextPk = _nextPk(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_MOVE(), bob, nextPk);
        vm.prank(alice);
        soulcats.quantumTransfer(1, bob, nextPk, sig);
        assertEq(soulcats.ownerOf(1), bob);
        assertEq(soulcats.pqKey(1), nextPk);
        assertEq(soulcats.pqNonce(1), 1);
        vm.prank(bob);
        vm.expectRevert(SoulCats.CatLocked.selector);
        soulcats.transferFrom(bob, alice, 1);
    }

    function test_MoveArrivesUnlocked() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_MOVE(), bob, bytes32(0));
        vm.prank(alice);
        soulcats.quantumTransfer(1, bob, bytes32(0), sig);
        assertEq(soulcats.pqKey(1), bytes32(0));
        vm.prank(bob);
        soulcats.transferFrom(bob, alice, 1);
        assertEq(soulcats.ownerOf(1), alice);
    }

    function test_RevertWhen_MoveRedirected() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_MOVE(), bob, bytes32(0));
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQSignature.selector);
        soulcats.quantumTransfer(1, makeAddr("mallory"), bytes32(0), sig);
    }

    function test_RevertWhen_MoveNextKeySwapped() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_MOVE(), bob, bytes32(0));
        vm.prank(alice);
        vm.expectRevert(SoulCats.BadPQSignature.selector);
        soulcats.quantumTransfer(1, bob, keccak256("attacker key"), sig);
    }

    function test_RevertWhen_MoveToZero() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_MOVE(), address(0), bytes32(0));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InvalidReceiver.selector, address(0)));
        soulcats.quantumTransfer(1, address(0), bytes32(0), sig);
    }

    function test_UnlockGas() public {
        _lock(1);
        bytes32[67] memory sig = _sig(phrase, 1, soulcats.PQ_UNLOCK(), address(0), bytes32(0));
        vm.prank(alice);
        uint256 g = gasleft();
        soulcats.quantumUnlock(1, sig);
        emit log_named_uint("quantumUnlock gas", g - gasleft());
    }
}
