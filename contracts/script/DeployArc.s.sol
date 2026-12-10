// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {HarvestLoan} from "../src/HarvestLoan.sol";

/// @notice Deploys HarvestLoan on Arc and opens the demo loan at 1/10,000 scale.
/// The caller becomes the farmer. Arc has no mint, so the loan uses real testnet USDC.
contract DeployArc is Script {
    /// USDC on Arc. The ERC-20 interface has 6 decimals.
    address constant USDC = 0x3600000000000000000000000000000000000000;

    function run() external {
        vm.startBroadcast();
        HarvestLoan loans = new HarvestLoan();
        // 800 paid-first and 200 paid-second units of $0.01. Principal $10, repayment $10.80.
        uint256 id = loans.open(
            USDC,
            10_000,
            800,
            200,
            10_500,
            12_000,
            uint64(block.timestamp + 30 days),
            uint64(block.timestamp + 365 days),
            keccak256("LOAN-0001 demo agreement v1"),
            "Rent land and buy seed"
        );
        vm.stopBroadcast();

        console.log("LOAN", address(loans));
        console.log("ID", id);
    }
}
