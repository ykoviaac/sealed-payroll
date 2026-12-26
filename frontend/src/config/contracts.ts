import type { Address } from "viem";

export const BSC_TESTNET_CHAIN_ID = 97 as const;
export const BSCSCAN_TESTNET_URL = "https://testnet.bscscan.com";

/** Official Zama BSC Testnet ERC-7984 cUSDCMock (6 decimals) */
export const CUSDC_MOCK_ADDRESS: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";

/** Underlying ERC-20 USDCMock on BSC Testnet */
export const USDC_MOCK_ADDRESS: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";

/** Zama BSC Testnet Host Contracts */
export const ZAMA_BSC_TESTNET_HOST = {
  ACL: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36" as Address,
  FHEVMExecutor: "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08" as Address,
  InputVerifier: "0xDd378841F0125656b97818d9d371e1027Df4c424" as Address,
  KMSVerifier: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB" as Address,
  RelayerURL: "https://relayer.testnet.zama.org",
} as const;

export const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

/** Live BSC Testnet (chainId 97) PayrollTreasury deployment */
/** Live BSC Testnet (chainId 97) PayrollTreasury v2 deployment (Sourcify exact_match) */
export const DEFAULT_BSC_TESTNET_TREASURY_ADDRESS: Address =
  "0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09";

/** Legacy v1 deployment kept for historical reference */
export const LEGACY_TREASURY_V1_ADDRESS: Address =
  "0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a";

export const SOURCIFY_V2_URL =
  "https://repo.sourcify.dev/97/0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09";

export function getTreasuryAddress(): Address {
  const envAddr = import.meta.env.VITE_TREASURY_ADDRESS as string | undefined;
  if (envAddr && /^0x[0-9a-fA-F]{40}$/.test(envAddr)) {
    return envAddr as Address;
  }
  return DEFAULT_BSC_TESTNET_TREASURY_ADDRESS;
}

export const USDC_DECIMALS = 6;

export function formatUSDC(raw: bigint): string {
  const whole = raw / 1_000_000n;
  const frac = raw % 1_000_000n;
  const fracStr = frac.toString().padStart(6, "0").slice(0, 2);
  return `$${whole.toLocaleString("en-US")}.${fracStr}`;
}

export function parseUSDC(input: string): bigint {
  const cleaned = input.replace(/[^0-9.]/g, "");
  if (!cleaned) return 0n;
  const [wholePart, fracPart = ""] = cleaned.split(".");
  const paddedFrac = (fracPart + "000000").slice(0, 6);
  return BigInt(wholePart || "0") * 1_000_000n + BigInt(paddedFrac);
}

export function isValidAddress(addr: string): addr is Address {
  return /^0x[0-9a-fA-F]{40}$/.test(addr.trim());
}

export const ERC7984_ABI = [
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
] as const;

export const PAYROLL_TREASURY_ABI = [
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "currentPeriodId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint64" }],
  },
  {
    type: "function",
    name: "nextRequestId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "authorizedAgents",
    stateMutability: "view",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "setPayeeCap",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "encCap", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "setPayeeActive",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "active", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "setAgent",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agent", type: "address" },
      { name: "authorized", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeAgent",
    stateMutability: "nonpayable",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [],
  },
  {
    type: "function",
    name: "grantAuditorAccess",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "auditor", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeAuditorAccess",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "auditor", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "advancePeriod",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "pay",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "encAmount", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "batchPay",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payees", type: "address[]" },
      { name: "encAmounts", type: "bytes32[]" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "submitPayoutRequest",
    stateMutability: "nonpayable",
    inputs: [
      { name: "encAmount", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [{ name: "requestId", type: "uint256" }],
  },
  {
    type: "function",
    name: "approvePayoutRequest",
    stateMutability: "nonpayable",
    inputs: [{ name: "requestId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "requestAggregateReveal",
    stateMutability: "nonpayable",
    inputs: [{ name: "periodId", type: "uint64" }],
    outputs: [],
  },
  {
    type: "function",
    name: "finalizeAggregateReveal",
    stateMutability: "nonpayable",
    inputs: [
      { name: "periodId", type: "uint64" },
      { name: "cleartextTotal", type: "uint64" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getPayeePolicy",
    stateMutability: "view",
    inputs: [{ name: "payee", type: "address" }],
    outputs: [
      { name: "cap", type: "bytes32" },
      { name: "spent", type: "bytes32" },
      { name: "lastPaid", type: "bytes32" },
      { name: "periodId", type: "uint64" },
      { name: "lastPaidAt", type: "uint64" },
      { name: "payoutCount", type: "uint32" },
      { name: "active", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "getPayees",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address[]" }],
  },
  {
    type: "function",
    name: "getPayoutRequest",
    stateMutability: "view",
    inputs: [{ name: "requestId", type: "uint256" }],
    outputs: [
      { name: "payee", type: "address" },
      { name: "requestedAmount", type: "bytes32" },
      { name: "createdAt", type: "uint64" },
      { name: "processed", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "getPeriodTotalHandle",
    stateMutability: "view",
    inputs: [{ name: "periodId", type: "uint64" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "isAuditorForPayee",
    stateMutability: "view",
    inputs: [
      { name: "payee", type: "address" },
      { name: "auditor", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "isPeriodRevealRequested",
    stateMutability: "view",
    inputs: [{ name: "periodId", type: "uint64" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "isPeriodTotalRevealed",
    stateMutability: "view",
    inputs: [{ name: "periodId", type: "uint64" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "revealedPeriodTotals",
    stateMutability: "view",
    inputs: [{ name: "periodId", type: "uint64" }],
    outputs: [{ name: "", type: "uint64" }],
  },
  {
    type: "event",
    name: "PayoutExecuted",
    inputs: [
      { indexed: true, name: "payee", type: "address" },
      { indexed: true, name: "executor", type: "address" },
      { indexed: true, name: "periodId", type: "uint64" },
      { indexed: false, name: "payoutCount", type: "uint32" },
    ],
  },
  {
    type: "event",
    name: "BatchPayoutExecuted",
    inputs: [
      { indexed: true, name: "executor", type: "address" },
      { indexed: true, name: "periodId", type: "uint64" },
      { indexed: false, name: "count", type: "uint256" },
    ],
  },
  {
    type: "event",
    name: "AuditorGranted",
    inputs: [
      { indexed: true, name: "payee", type: "address" },
      { indexed: true, name: "auditor", type: "address" },
    ],
  },
  {
    type: "event",
    name: "AuditorRevoked",
    inputs: [
      { indexed: true, name: "payee", type: "address" },
      { indexed: true, name: "auditor", type: "address" },
    ],
  },
  {
    type: "event",
    name: "AggregateRevealRequested",
    inputs: [
      { indexed: true, name: "periodId", type: "uint64" },
      { indexed: false, name: "totalHandle", type: "bytes32" },
    ],
  },
  {
    type: "event",
    name: "AggregateTotalRevealed",
    inputs: [
      { indexed: true, name: "periodId", type: "uint64" },
      { indexed: false, name: "cleartextTotal", type: "uint64" },
    ],
  },
  {
    type: "event",
    name: "PayoutRequestSubmitted",
    inputs: [
      { indexed: true, name: "requestId", type: "uint256" },
      { indexed: true, name: "payee", type: "address" },
    ],
  },
  {
    type: "event",
    name: "PayoutRequestApproved",
    inputs: [
      { indexed: true, name: "requestId", type: "uint256" },
      { indexed: true, name: "payee", type: "address" },
      { indexed: true, name: "approver", type: "address" },
    ],
  },
  {
    type: "function",
    name: "getPayees",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address[]" }],
  },
  {
    type: "function",
    name: "getLifetimeEarned",
    stateMutability: "view",
    inputs: [{ name: "payee", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "nextIncomeProofId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "proveIncomeAbove",
    stateMutability: "nonpayable",
    inputs: [
      { name: "threshold", type: "uint64" },
      { name: "verifier", type: "address" },
    ],
    outputs: [{ name: "proofId", type: "uint256" }],
  },
  {
    type: "function",
    name: "requestIncomeProofReveal",
    stateMutability: "nonpayable",
    inputs: [{ name: "proofId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "finalizeIncomeProofReveal",
    stateMutability: "nonpayable",
    inputs: [
      { name: "proofId", type: "uint256" },
      { name: "cleartextPassed", type: "bool" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getIncomeProof",
    stateMutability: "view",
    inputs: [{ name: "proofId", type: "uint256" }],
    outputs: [
      { name: "payee", type: "address" },
      { name: "verifier", type: "address" },
      { name: "threshold", type: "uint64" },
      { name: "result", type: "bytes32" },
      { name: "createdAt", type: "uint64" },
      { name: "revealRequested", type: "bool" },
      { name: "verified", type: "bool" },
      { name: "attestedPassed", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "unshieldSalary",
    stateMutability: "nonpayable",
    inputs: [
      { name: "encAmount", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
      { name: "recipient", type: "address" },
    ],
    outputs: [{ name: "unwrapRequestId", type: "bytes32" }],
  },
  {
    type: "function",
    name: "finalizeUnshield",
    stateMutability: "nonpayable",
    inputs: [
      { name: "unwrapRequestId", type: "bytes32" },
      { name: "cleartextAmount", type: "uint64" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

export const USDC_MOCK_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;
