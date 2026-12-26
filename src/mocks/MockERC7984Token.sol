// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {MockUSDC} from "./MockUSDC.sol";

/**
 * @title MockERC7984Token
 * @notice Local test mock matching BSC Testnet cUSDCMock (6 decimals, ERC-7984 + ERC20Wrapper).
 * @dev Used strictly in local Foundry tests; BSC Testnet deployments use
 *      cUSDCMock at 0xbD875FBC6048461f703691793049Da082CeF9e78 wrapping
 *      USDCMock at 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC.
 */
contract MockERC7984Token is ERC7984ERC20Wrapper, ZamaBscConfig {
    MockUSDC public immutable mockUsdc;

    constructor()
        ERC7984("Confidential USD Coin Mock", "cUSDC", "")
        ERC7984ERC20Wrapper(IERC20(address(new MockUSDC())))
    {
        mockUsdc = MockUSDC(underlying());
    }

    function mint(address to, uint64 amount) external returns (euint64) {
        mockUsdc.mint(address(this), uint256(amount) * rate());
        return _mint(to, FHE.asEuint64(amount));
    }
}
