// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title MockUSDC
 * @notice 6-decimal ERC-20 mock matching BSC Testnet USDCMock (0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC).
 */
contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin Mock", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
