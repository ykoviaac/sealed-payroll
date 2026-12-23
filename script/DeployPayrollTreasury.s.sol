// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PayrollTreasury} from "../src/PayrollTreasury.sol";

/**
 * @title DeployPayrollTreasury
 * @notice Deploys PayrollTreasury to BNB Smart Chain Testnet (chainId 97) using cUSDCMock.
 * @dev Requires DEPLOYER_PRIVATE_KEY in environment (never hardcode keys).
 */
contract DeployPayrollTreasury is Script {
    /// @notice Official Zama BSC Testnet cUSDCMock (ERC-7984 wrapper, 6 decimals).
    address public constant BSC_TESTNET_CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    /// @notice Default 30-day payroll period.
    uint64 public constant DEFAULT_PERIOD_DURATION = 30 days;

    function run() external returns (PayrollTreasury treasury) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address employer = vm.envOr("EMPLOYER_ADDRESS", vm.addr(deployerKey));
        address tokenAddr = vm.envOr("CUSDC_TOKEN_ADDRESS", BSC_TESTNET_CUSDC_MOCK);
        uint64 periodDuration = uint64(vm.envOr("PERIOD_DURATION_SECONDS", uint256(DEFAULT_PERIOD_DURATION)));

        vm.startBroadcast(deployerKey);
        treasury = new PayrollTreasury(tokenAddr, employer, periodDuration);
        vm.stopBroadcast();

        console2.log("PayrollTreasury deployed at:", address(treasury));
        console2.log("Token (cUSDCMock):", tokenAddr);
        console2.log("Employer:", employer);
        console2.log("Period duration (s):", periodDuration);
    }
}
