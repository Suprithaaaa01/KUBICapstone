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
            // Stands in for the hash of the signed loan agreement.
            keccak256("LOAN-0001 demo agreement v1"),
            "Rent land and buy seed"
        );
        usd.mint(0x70997970C51812dc3A010C7d01b50e0d17dc79C8, 2_000_000e6);
        usd.mint(0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC, 2_000_000e6);
        usd.mint(0x90F79bf6EB2c4f870365E785982E1f101E93b906, 2_000_000e6);
        vm.stopBroadcast();

        console.log("USDC", address(usd));
        console.log("LOAN", address(loans));
        console.log("ID", id);
    }
}
