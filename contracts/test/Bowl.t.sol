// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Bowl} from "../src/Bowl.sol";

contract BowlTest is Test {
    Bowl bowl;
    address safe = makeAddr("safe");
    address keeper = makeAddr("keeper");
    address payable compute = payable(makeAddr("compute"));
    address stranger = makeAddr("stranger");

    function setUp() public {
        bowl = new Bowl(safe, keeper, compute, 500); // 5% of balance per epoch, max
        vm.deal(address(this), 1000 ether);
        (bool ok,) = address(bowl).call{value: 100 ether}("");
        assertTrue(ok);
        vm.warp(1_800_000_000);
    }

    // ------------------------------------------------------------ epochs

    function test_PostEpochPaysCompute() public {
        vm.prank(keeper);
        bowl.postEpoch(1, 5 ether, bytes32("root"), bytes32("rcpt"));
        assertEq(compute.balance, 5 ether);
        assertEq(address(bowl).balance, 95 ether);
        assertEq(bowl.currentEpoch(), 1);
        assertEq(bowl.totalPaid(), 5 ether);
    }

    function test_RevertWhen_OverCap() public {
        vm.prank(keeper);
        vm.expectRevert(Bowl.OverCap.selector);
        bowl.postEpoch(1, 5 ether + 1, bytes32(0), bytes32(0));
    }

    function test_RevertWhen_NotKeeper() public {
        vm.prank(stranger);
        vm.expectRevert(Bowl.NotKeeper.selector);
        bowl.postEpoch(1, 1 ether, bytes32(0), bytes32(0));
    }

    function test_RevertWhen_SkippingEpoch() public {
        vm.prank(keeper);
        vm.expectRevert(Bowl.BadEpoch.selector);
        bowl.postEpoch(2, 1 ether, bytes32(0), bytes32(0));
    }

    function test_EpochGapEnforced() public {
        vm.startPrank(keeper);
        bowl.postEpoch(1, 1 ether, bytes32(0), bytes32(0));
        vm.expectRevert(Bowl.TooSoon.selector);
        bowl.postEpoch(2, 1 ether, bytes32(0), bytes32(0));
        vm.warp(block.timestamp + 55 minutes);
        bowl.postEpoch(2, 1 ether, bytes32(0), bytes32(0));
        vm.stopPrank();
        assertEq(bowl.currentEpoch(), 2);
    }

    function test_PauseBlocksPosting() public {
        vm.prank(safe);
        bowl.setPaused(true);
        vm.prank(keeper);
        vm.expectRevert(Bowl.IsPaused.selector);
        bowl.postEpoch(1, 1 ether, bytes32(0), bytes32(0));
    }

    // ------------------------------------------------------------ allowances

    function test_VerifyAllowance() public {
        bytes32 leafA = keccak256(bytes.concat(keccak256(abi.encode(uint256(1), uint256(0.01 ether)))));
        bytes32 leafB = keccak256(bytes.concat(keccak256(abi.encode(uint256(2), uint256(0.03 ether)))));
        bytes32 root = leafA < leafB ? keccak256(abi.encode(leafA, leafB)) : keccak256(abi.encode(leafB, leafA));

        vm.prank(keeper);
        bowl.postEpoch(1, 1 ether, root, bytes32(0));

        bytes32[] memory proofA = new bytes32[](1);
        proofA[0] = leafB;
        assertTrue(bowl.verifyAllowance(1, 1, 0.01 ether, proofA));
        assertFalse(bowl.verifyAllowance(1, 1, 0.02 ether, proofA));
    }

    // ------------------------------------------------------------ timelocks

    function test_KeeperChangeIsTimelocked() public {
        address newKeeper = makeAddr("newKeeper");
        vm.startPrank(safe);
        bowl.proposeKeeper(newKeeper);
        vm.expectRevert(Bowl.TimelockActive.selector);
        bowl.executeKeeper();
        vm.warp(block.timestamp + 2 days);
        bowl.executeKeeper();
        vm.stopPrank();
        assertEq(bowl.keeper(), newKeeper);
    }

    function test_ComputeWalletChangeIsTimelocked() public {
        address payable w = payable(makeAddr("newCompute"));
        vm.startPrank(safe);
        bowl.proposeComputeWallet(w);
        vm.expectRevert(Bowl.TimelockActive.selector);
        bowl.executeComputeWallet();
        vm.warp(block.timestamp + 2 days);
        bowl.executeComputeWallet();
        vm.stopPrank();
        assertEq(bowl.computeWallet(), w);
    }

    // ------------------------------------------------------------ owner withdraw

    function test_OwnerWithdrawsAnyAmountImmediately() public {
        address payable to = payable(makeAddr("treasury"));
        vm.expectEmit(true, false, false, true);
        emit Bowl.Withdrawn(to, 30 ether);
        vm.prank(safe);
        bowl.withdraw(to, 30 ether);
        assertEq(to.balance, 30 ether);
        assertEq(address(bowl).balance, 70 ether);
    }

    function test_OwnerWithdrawsEverything() public {
        address payable to = payable(makeAddr("treasury"));
        vm.prank(safe);
        bowl.withdraw(to, type(uint256).max);
        assertEq(to.balance, 100 ether);
        assertEq(address(bowl).balance, 0);
    }

    function test_WithdrawWorksWhilePaused() public {
        address payable to = payable(makeAddr("treasury"));
        vm.startPrank(safe);
        bowl.setPaused(true);
        bowl.withdraw(to, 10 ether);
        vm.stopPrank();
        assertEq(to.balance, 10 ether);
    }

    function test_RevertWhen_WithdrawTooMuch() public {
        vm.prank(safe);
        vm.expectRevert(Bowl.InsufficientBalance.selector);
        bowl.withdraw(payable(makeAddr("treasury")), 100 ether + 1);
    }

    function test_RevertWhen_WithdrawToZero() public {
        vm.prank(safe);
        vm.expectRevert(Bowl.ZeroAddress.selector);
        bowl.withdraw(payable(address(0)), 1 ether);
    }

    function test_RevertWhen_StrangerWithdraws() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        bowl.withdraw(payable(stranger), 1 ether);
    }

    function test_RevertWhen_KeeperWithdraws() public {
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        bowl.withdraw(payable(keeper), 1 ether);
    }

    function test_RevertWhen_StrangerAdmin() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        bowl.proposeKeeper(stranger);
    }

    function test_RevertWhen_BadBps() public {
        vm.expectRevert(Bowl.BadBps.selector);
        new Bowl(safe, keeper, compute, 1001);
    }
}
