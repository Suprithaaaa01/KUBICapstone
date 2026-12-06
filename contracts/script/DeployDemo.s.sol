// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {HarvestLoan} from "../src/HarvestLoan.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

/// @notice Deploys the demo loan: $100,000 principal, $108,000 agreed repayment.
contract DeployDemo is Script {
    function run() external {
        vm.startBroadcast();
        MockUSDC usd = new MockUSDC();
        HarvestLoan loans = new HarvestLoan();
        uint256 id = loans.open(
            address(usd),
            100e6,
            800,
            200,
            105e6,
            120e6,
            uint64(block.timestamp + 30 days),
            uint64(block.timestamp + 365 days),
            "Rent land and buy seed"
        );
        vm.stopBroadcast();

        console.log("MockUSDC", address(usd));
        console.log("HarvestLoan", address(loans));
        console.log("loan id", id);
    }
}
