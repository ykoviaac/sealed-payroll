// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/**
 * @title MockERC7984Token
 * @notice Local test mock matching BSC Testnet cUSDCMock (6 decimals, ERC-7984).
 * @dev Used strictly in local Foundry tests; BSC Testnet deployments use
 *      cUSDCMock at 0xbD875FBC6048461f703691793049Da082CeF9e78.
 */
contract MockERC7984Token is ERC7984, ZamaBscConfig {
    constructor() ERC7984("Confidential USD Coin Mock", "cUSDC", "") {}

    function mint(address to, uint64 amount) external returns (euint64) {
        return _mint(to, FHE.asEuint64(amount));
    }
}
