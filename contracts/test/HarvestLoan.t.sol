// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {HarvestLoan} from "../src/HarvestLoan.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract HarvestLoanTest is Test {
    HarvestLoan internal loans;
    MockUSDC internal usd;

    address internal farmer = makeAddr("farmer");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal platform = makeAddr("platform");

    uint256 internal constant UNIT = 100e6;
    uint256 internal constant FIRST_CAP = 105e6;
    uint256 internal constant SECOND_CAP = 120e6;

    function setUp() public {
        usd = new MockUSDC();
        loans = new HarvestLoan();
        usd.mint(alice, 1_000_000e6);
        usd.mint(bob, 1_000_000e6);
        usd.mint(platform, 1_000_000e6);

        vm.prank(farmer);
        loans.open(
            address(usd),
            UNIT,
            800,
            200,
            FIRST_CAP,
            SECOND_CAP,
            uint64(block.timestamp + 30 days),
            uint64(block.timestamp + 365 days),
            "Rent land and buy seed"
        );
    }

    function _approve(address who, uint256 amount) internal {
        vm.prank(who);
        usd.approve(address(loans), amount);
    }

    function _fill() internal {
        _approve(alice, 800 * UNIT);
        vm.prank(alice);
        loans.fund(1, true, 800, "local");

        _approve(bob, 200 * UNIT);
        vm.prank(bob);
        loans.fund(1, false, 200, "other-chain");
    }

    function _repayAndSettle(uint256 amount) internal {
        _approve(platform, amount);
        vm.prank(platform);
        loans.repay(1, keccak256(abi.encodePacked("only-", amount)), amount);
        vm.prank(farmer);
        loans.settle(1);
    }

    function test_storyTermsAndNoDebtBeforeFunding() public view {
        assertEq(loans.repaymentDue(1), 108_000e6);
        assertEq(loans.outstanding(1), 0);
        assertEq(uint256(loans.displayStatus(1)), uint256(HarvestLoan.DisplayStatus.Funding));
    }

    function test_settlementTable() public {
        _fill();
        uint256[7] memory collected = [uint256(108_000e6), 104_000e6, 100_000e6, 90_000e6, 84_000e6, 80_000e6, 70_000e6];
        uint256[7] memory firstPer = [uint256(105e6), 105e6, 105e6, 105e6, 105e6, 100e6, 87.5e6];
        uint256[7] memory secondPer = [uint256(120e6), 100e6, 80e6, 30e6, 0, 0, 0];

        for (uint256 i = 0; i < collected.length; i++) {
            (uint256 senior, uint256 junior,, , , uint256 stillOwed) = loans.preview(1, collected[i]);
            assertEq(senior, firstPer[i], "senior");
            assertEq(junior, secondPer[i], "junior");
            assertEq(stillOwed, 108_000e6 - collected[i], "owed");
        }

        (uint256 zeroSenior, uint256 zeroJunior,, , , uint256 allOwed) = loans.preview(1, 0);
        assertEq(zeroSenior, 0);
        assertEq(zeroJunior, 0);
        assertEq(allOwed, 108_000e6);
    }

    function test_mariaAndDevonAtNinetyThousand() public view {
        (uint256 senior, uint256 junior,, , ,) = loans.preview(1, 90_000e6);
        assertEq(senior * 10, 1_050e6);
        assertEq(junior * 5, 150e6);
    }

    function test_stressCasePaysAbout99DollarsToSenior() public view {
        (uint256 senior, uint256 junior,, , ,) = loans.preview(1, 79_500e6);
        assertEq(senior, 99.375e6);
        assertEq(junior, 0);
    }

    function test_splitReceiptsMatchOneReceipt() public {
        _fill();
        _approve(platform, 90_000e6);
        vm.prank(platform);
        loans.repay(1, keccak256("receipt-a"), 60_000e6);
        vm.prank(platform);
        loans.repay(1, keccak256("receipt-b"), 30_000e6);
        vm.prank(farmer);
        loans.settle(1);

        (, , , , uint256 firstPool, uint256 secondPool) = loans.state(1);
        assertEq(firstPool, 84_000e6);
        assertEq(secondPool, 6_000e6);
        assertEq(loans.outstanding(1), 18_000e6);
    }

    function test_duplicatePaymentCannotPayTwice() public {
        _fill();
        _approve(platform, 120_000e6);
        bytes32 id = keccak256("receipt-a");
        vm.prank(platform);
        loans.repay(1, id, 60_000e6);
        vm.expectRevert(HarvestLoan.DuplicatePayment.selector);
        vm.prank(platform);
        loans.repay(1, id, 60_000e6);
        assertEq(loans.outstanding(1), 48_000e6);
    }

    function test_excessReturnsToPayerAndDoesNotRaiseTheCap() public {
        _fill();
        usd.mint(platform, 20_000e6);
        _approve(platform, 120_000e6);
        uint256 before = usd.balanceOf(platform);
        vm.prank(platform);
        loans.repay(1, keccak256("too-much"), 120_000e6);
        assertEq(before - usd.balanceOf(platform), 108_000e6);
        assertEq(loans.outstanding(1), 0);

        vm.prank(farmer);
        loans.settle(1);
        (uint256 senior, uint256 junior,, , ,) = loans.preview(1, 120_000e6);
        assertEq(senior, 105e6);
        assertEq(junior, 120e6);
    }

    function test_fullHarvestPaysCaps() public {
        _fill();
        assertEq(usd.balanceOf(farmer), 100_000e6);
        _repayAndSettle(108_000e6);

        vm.prank(alice);
        loans.claim(1);
        vm.prank(bob);
        loans.claim(1);

        assertEq(usd.balanceOf(alice), 1_000_000e6 - 80_000e6 + 84_000e6);
        assertEq(usd.balanceOf(bob), 1_000_000e6 - 20_000e6 + 24_000e6);
        assertEq(loans.outstanding(1), 0);
        assertEq(uint256(loans.displayStatus(1)), uint256(HarvestLoan.DisplayStatus.Resolved));
    }

    function test_ninetyThousandLeavesEighteenThousandAndPays105And30() public {
        _fill();
        _repayAndSettle(90_000e6);
        assertEq(loans.outstanding(1), 18_000e6);

        uint256 aliceBefore = usd.balanceOf(alice);
        uint256 bobBefore = usd.balanceOf(bob);
        vm.prank(alice);
        loans.claim(1);
        vm.prank(bob);
        loans.claim(1);
        assertEq(usd.balanceOf(alice) - aliceBefore, 800 * 105e6);
        assertEq(usd.balanceOf(bob) - bobBefore, 200 * 30e6);

        (uint256 deposited, uint256 disbursed, uint256 refunded,, uint256 gross, uint256 accepted, uint256 returnedExcess, uint256 claimed) =
            loans.books(1);
        assertEq(deposited, disbursed + refunded);
        assertEq(gross, accepted + returnedExcess);
        assertEq(claimed, accepted);
    }

    function test_dueDateAloneDoesNotResolveTheLoan() public {
        _fill();
        vm.warp(block.timestamp + 365 days);
        assertEq(uint256(loans.displayStatus(1)), uint256(HarvestLoan.DisplayStatus.PastDue));

        _approve(platform, 10_000e6);
        vm.prank(platform);
        loans.repay(1, keccak256("late"), 10_000e6);
        assertEq(uint256(loans.displayStatus(1)), uint256(HarvestLoan.DisplayStatus.PastDue));
        assertEq(loans.outstanding(1), 98_000e6);

        vm.prank(alice);
        loans.settle(1);
        assertEq(uint256(loans.displayStatus(1)), uint256(HarvestLoan.DisplayStatus.Resolved));
    }

    function test_unfilledDeadlineRefundsAndCreatesNoDebt() public {
        _approve(alice, 3 * UNIT);
        vm.prank(alice);
        loans.fund(1, true, 3, "local");
        assertEq(usd.balanceOf(farmer), 0);

        vm.expectRevert(HarvestLoan.DeadlinePending.selector);
        loans.cancel(1);

        vm.warp(block.timestamp + 30 days);
        loans.cancel(1);
        assertEq(loans.outstanding(1), 0);

        vm.prank(alice);
        loans.refund(1);
        assertEq(usd.balanceOf(alice), 1_000_000e6);
        assertEq(usd.balanceOf(farmer), 0);

        (uint256 deposited, uint256 disbursed, uint256 refunded, uint256 held,,,,) = loans.books(1);
        assertEq(disbursed, 0);
        assertEq(deposited, refunded + held);
        assertEq(held, 0);
    }

    function test_neitherClassCanSellPastItsCap() public {
        _approve(alice, 800 * UNIT);
        vm.prank(alice);
        loans.fund(1, true, 800, "local");
        vm.expectRevert(HarvestLoan.TooManyUnits.selector);
        vm.prank(bob);
        loans.fund(1, true, 1, "local");
        assertEq(usd.balanceOf(farmer), 0);
    }

    function test_outsiderCannotSettleBeforeDueDate() public {
        _fill();
        vm.expectRevert(HarvestLoan.SettleNotAllowed.selector);
        vm.prank(alice);
        loans.settle(1);
    }
}
