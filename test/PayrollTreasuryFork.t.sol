// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PayrollTreasury} from "../src/PayrollTreasury.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ILiveCUSDC {
    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function underlying() external view returns (address);
    function rate() external view returns (uint256);
    function isOperator(address holder, address spender) external view returns (bool);
    function wrap(address to, uint256 amount) external returns (bytes32);
}

interface ILiveUSDCMock is IERC20 {
    function mint(address to, uint256 amount) external;
}

/**
 * @title PayrollTreasuryForkTest
 * @notice Live BSC Testnet (chainId 97) fork tests against deployed cUSDCMock, USDCMock,
 *         and PayrollTreasury v2 (0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09).
 * @dev Run with:
 *      forge test --match-path test/PayrollTreasuryFork.t.sol --fork-url https://bsc-testnet-rpc.publicnode.com -vv
 */
contract PayrollTreasuryForkTest is Test {
    address internal constant LIVE_TREASURY_V2 = 0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09;
    address internal constant LIVE_CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address internal constant LIVE_USDC = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    address internal constant LIVE_EMPLOYER = 0x84284267FE40e57Ad3c75Fa08D347402B63993bD;
    address internal constant LIVE_EMPLOYEE1 = 0xbc1a229D92197622641cf715359f98563471c1A3;

    function _requireBscTestnetFork() internal view {
        if (block.chainid != 97) {
            // Skip gracefully during local non-fork `forge test` runs
            return;
        }
    }

    function testFork_01_LiveCUSDCAndUSDCMockMetadata() public view {
        if (block.chainid != 97) return;

        ILiveCUSDC cusdc = ILiveCUSDC(LIVE_CUSDC);
        assertEq(cusdc.decimals(), 6);
        assertEq(cusdc.underlying(), LIVE_USDC);
        assertEq(cusdc.rate(), 1);
        assertGt(bytes(cusdc.name()).length, 0);
    }

    function testFork_02_LivePayrollTreasuryV2StateAndVerifiedIncomeProof() public view {
        if (block.chainid != 97) return;

        PayrollTreasury treasury = PayrollTreasury(LIVE_TREASURY_V2);
        assertEq(treasury.owner(), LIVE_EMPLOYER);
        assertEq(address(treasury.token()), LIVE_CUSDC);
        assertEq(treasury.currentPeriodId(), 1);

        address[] memory payees = treasury.getPayees();
        assertGe(payees.length, 2);
        assertEq(payees[0], LIVE_EMPLOYEE1);

        // Verify on-chain KMS-attested income-threshold proof #0 (income >= $3,000: TRUE)
        assertGe(treasury.nextIncomeProofId(), 1);
        (
            address payee,
            ,
            uint64 threshold,
            ,
            ,
            bool revealRequested,
            bool verified,
            bool attestedPassed
        ) = treasury.getIncomeProof(0);

        assertEq(payee, LIVE_EMPLOYEE1);
        assertEq(threshold, 3_000 * 1_000_000);
        assertTrue(revealRequested);
        assertTrue(verified);
        assertTrue(attestedPassed);
    }

    function testFork_03_LiveEmployee1UnshieldedPlainUSDCBalance() public view {
        if (block.chainid != 97) return;

        uint256 plainUsdcBal = IERC20(LIVE_USDC).balanceOf(LIVE_EMPLOYEE1);
        assertEq(plainUsdcBal, 1_000 * 1_000_000);
    }

    function testFork_04_LiveCUSDC_OperatorAndFreshMintApproveInFork() public {
        if (block.chainid != 97) return;

        ILiveCUSDC cusdc = ILiveCUSDC(LIVE_CUSDC);
        assertTrue(cusdc.isOperator(LIVE_EMPLOYER, LIVE_TREASURY_V2));

        // Verify live USDCMock mint + approve against live cUSDCMock wrapper in fork state
        address tester = address(0xBEEF);
        ILiveUSDCMock(LIVE_USDC).mint(tester, 500 * 1_000_000);
        assertEq(IERC20(LIVE_USDC).balanceOf(tester), 500 * 1_000_000);

        vm.prank(tester);
        IERC20(LIVE_USDC).approve(LIVE_CUSDC, 500 * 1_000_000);
        assertEq(IERC20(LIVE_USDC).allowance(tester, LIVE_CUSDC), 500 * 1_000_000);
    }
}
