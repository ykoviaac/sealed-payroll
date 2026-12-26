// Auto-synced verified BSC Testnet (chainId 97) execution evidence from evidence/onchain-proof.json
export interface OnchainTxRecord {
  step: string;
  description: string;
  hash: string;
  blockNumber: number;
  gasUsed: string;
  status: string;
  bscScanUrl: string;
}

export interface OnchainCheckRecord {
  name: string;
  passed: boolean;
  detail: string;
}

export const ONCHAIN_PROOF = {
  "network": "BNB Smart Chain Testnet",
  "chainId": 97,
  "rpcUrl": "https://bsc-testnet-rpc.publicnode.com",
  "executedAtUtc": "2026-12-26T20:27:58.393Z",
  "contracts": {
    "payrollTreasuryV2": "0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09",
    "payrollTreasuryV2SourcifyMatch": "exact_match",
    "payrollTreasuryV2DeployTx": "0xdce5ae5fe7c5be5d38bb462ff93f5c800b9481d32378cec188e9d9b3255bd143",
    "payrollTreasuryV1Legacy": "0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a",
    "cUSDCMock": "0xbD875FBC6048461f703691793049Da082CeF9e78",
    "USDCMock": "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC"
  },
  "actors": {
    "employer": "0x84284267FE40e57Ad3c75Fa08D347402B63993bD",
    "employee1": "0xbc1a229D92197622641cf715359f98563471c1A3",
    "employee2": "0x292B797b98cE71254bA1b3426303Ef1eaBB9A36c",
    "auditor": "0x886456Ec0C0774d21546EF45766B742d5C1FABC8"
  },
  "transactions": [
    {
      "step": "01_deploy_treasury_v2",
      "description": "Deploy upgraded PayrollTreasury v2 (income-threshold proofs + ERC-7984 unshielding) on BSC Testnet",
      "hash": "0xdce5ae5fe7c5be5d38bb462ff93f5c800b9481d32378cec188e9d9b3255bd143",
      "blockNumber": 150790346,
      "gasUsed": "3568754",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0xdce5ae5fe7c5be5d38bb462ff93f5c800b9481d32378cec188e9d9b3255bd143"
    },
    {
      "step": "02_fund_employee1_gas",
      "description": "Fund ephemeral Employee #1 wallet with 0.008 tBNB for on-chain FHE threshold proof & unshielding",
      "hash": "0x27dd368561bca498c87dc21e5ec30549a2ab5bdff5483eb66caf10744e1adcbc",
      "blockNumber": 150790624,
      "gasUsed": "21000",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x27dd368561bca498c87dc21e5ec30549a2ab5bdff5483eb66caf10744e1adcbc"
    },
    {
      "step": "03_mint_usdc_mock",
      "description": "Mint 25,000 plain USDCMock to Employer wallet",
      "hash": "0x55b9e371e380aedce603ed32fb47e970d2df091b73ef7175cbd73c71b80e11ee",
      "blockNumber": 150790634,
      "gasUsed": "52587",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x55b9e371e380aedce603ed32fb47e970d2df091b73ef7175cbd73c71b80e11ee"
    },
    {
      "step": "04_approve_usdc_for_wrap",
      "description": "Approve cUSDCMock wrapper to pull 25,000 USDCMock",
      "hash": "0xc1453b95e637902b2b21df2365ade4b79de0db153fa893e00a73d59c07f5db63",
      "blockNumber": 150790644,
      "gasUsed": "46904",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0xc1453b95e637902b2b21df2365ade4b79de0db153fa893e00a73d59c07f5db63"
    },
    {
      "step": "05_shield_wrap_cusdc",
      "description": "Shield 25,000 USDCMock into confidential ERC-7984 cUSDCMock",
      "hash": "0x7aeb4772a6c270ef34e96f68011a8079f5c6f1e01e6d067571f279d5621fb2db",
      "blockNumber": 150790652,
      "gasUsed": "374973",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x7aeb4772a6c270ef34e96f68011a8079f5c6f1e01e6d067571f279d5621fb2db"
    },
    {
      "step": "06_set_treasury_operator",
      "description": "Authorize PayrollTreasury v2 as ERC-7984 operator on Employer cUSDCMock balance",
      "hash": "0x7720a221cbeb04228073b2cd0432082b52dfe5bf110ebbac1d3ce68da611b36b",
      "blockNumber": 150790662,
      "gasUsed": "51234",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x7720a221cbeb04228073b2cd0432082b52dfe5bf110ebbac1d3ce68da611b36b"
    },
    {
      "step": "07_set_payee1_encrypted_cap",
      "description": "Set encrypted per-period spending cap ($5,000 ciphertext) for Employee #1 via Zama FHE",
      "hash": "0x3634dcda7c56e1048140f1275aa36b6dbdbeaa1a59b022d9a7a5cce29fd61c1f",
      "blockNumber": 150790686,
      "gasUsed": "690633",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x3634dcda7c56e1048140f1275aa36b6dbdbeaa1a59b022d9a7a5cce29fd61c1f"
    },
    {
      "step": "08_set_payee2_encrypted_cap",
      "description": "Set encrypted per-period spending cap ($3,000 ciphertext) for Employee #2 via Zama FHE",
      "hash": "0xa91addbe30aefd75c55ea697b9b30b66f7faccb2e0dcc3ca58a58223f0840c36",
      "blockNumber": 150790706,
      "gasUsed": "673497",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0xa91addbe30aefd75c55ea697b9b30b66f7faccb2e0dcc3ca58a58223f0840c36"
    },
    {
      "step": "09_pay_employee1_under_cap",
      "description": "Execute confidential pay() of $3,500 encrypted cUSDC to Employee #1 (within $5,000 cap)",
      "hash": "0x6c3c062bc88d1ac49e3ff2831ede08fac6a47d032ef7e9ab86e7dc1ff1108490",
      "blockNumber": 150790724,
      "gasUsed": "1027414",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x6c3c062bc88d1ac49e3ff2831ede08fac6a47d032ef7e9ab86e7dc1ff1108490"
    },
    {
      "step": "10_pay_employee1_over_cap_silent_zero",
      "description": "Attempt over-cap $2,500 payout ($3,500+$2,500 > $5,000 cap): succeeds on-chain without reverting, silently transfers 0 via FHE.select",
      "hash": "0xf6685dc8e1fde65183fc64316a2c3bc9a97400824f540c06eb67814cab51127e",
      "blockNumber": 150790743,
      "gasUsed": "1002001",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0xf6685dc8e1fde65183fc64316a2c3bc9a97400824f540c06eb67814cab51127e"
    },
    {
      "step": "11_batch_pay_two_employees",
      "description": "Execute confidential batchPay() to Employee #1 ($1,000) and Employee #2 ($1,500) in a single FHE tx",
      "hash": "0x76a54026d39fa6b743345b00957a844124b444afa2537044181b9be218bbd09f",
      "blockNumber": 150790761,
      "gasUsed": "1753742",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x76a54026d39fa6b743345b00957a844124b444afa2537044181b9be218bbd09f"
    },
    {
      "step": "12_grant_auditor_selective_disclosure",
      "description": "Grant Auditor read-only FHE ACL disclosure for Employee #1 only (Employee #2 remains opaque)",
      "hash": "0x4014cffc206db09c108011e034c567dbfd29ac05a2fd04df153f0734702bea02",
      "blockNumber": 150790770,
      "gasUsed": "223788",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x4014cffc206db09c108011e034c567dbfd29ac05a2fd04df153f0734702bea02"
    },
    {
      "step": "13_prove_income_above_threshold",
      "description": "Employee #1 proves encrypted lifetime earnings >= $3,000 to Auditor via FHE.ge without revealing exact $4,500 salary",
      "hash": "0x3e5129524523f2cc127ea374422ce201a5a9eebbcd6cb322406ec86fbd47fa60",
      "blockNumber": 150790779,
      "gasUsed": "314555",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x3e5129524523f2cc127ea374422ce201a5a9eebbcd6cb322406ec86fbd47fa60"
    },
    {
      "step": "14_request_income_proof_reveal",
      "description": "Employee #1 marks income-threshold boolean handle publicly decryptable for on-chain KMS attestation",
      "hash": "0x4c6f2b0fb6d800b2a4cda30bf912e65b2e1600a60e969893c8792949e93ceca1",
      "blockNumber": 150790789,
      "gasUsed": "88177",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x4c6f2b0fb6d800b2a4cda30bf912e65b2e1600a60e969893c8792949e93ceca1"
    },
    {
      "step": "15_finalize_income_proof_kms",
      "description": "Finalize KMS-verified boolean attestation on-chain (income >= $3,000: TRUE) without revealing exact $4,500 salary",
      "hash": "0x0edb9cde799e60005bfee106e9a4ac78349c32c6310f6d5850658869207e033a",
      "blockNumber": 150791242,
      "gasUsed": "377083",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x0edb9cde799e60005bfee106e9a4ac78349c32c6310f6d5850658869207e033a"
    },
    {
      "step": "16_employee1_set_operator_for_unshield",
      "description": "Employee #1 authorizes PayrollTreasury v2 as ERC-7984 operator for salary unshielding",
      "hash": "0x16de50f5f892e9623ec850398c6613aa1f4ceeff255ef0d43326073b6bc954bf",
      "blockNumber": 150790798,
      "gasUsed": "51234",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x16de50f5f892e9623ec850398c6613aa1f4ceeff255ef0d43326073b6bc954bf"
    },
    {
      "step": "17_unshield_salary_to_usdc",
      "description": "Employee #1 initiates unshieldSalary() of $1,000 shielded cUSDC back to plain USDCMock",
      "hash": "0x9c51d1abc7a40fc685b47cbe28f6c9cc27eac8a0e2bbea4eb365a72aeab60fb1",
      "blockNumber": 150790817,
      "gasUsed": "643812",
      "status": "success",
      "bscScanUrl": "https://testnet.bscscan.com/tx/0x9c51d1abc7a40fc685b47cbe28f6c9cc27eac8a0e2bbea4eb365a72aeab60fb1"
    }
  ],
  "checks": [
    {
      "name": "income_proof_created",
      "passed": true,
      "detail": "proofId=0 handle=0x7491e4ab474722238aa9fe229b8561cb17fa0f807fff00000000000000610000"
    },
    {
      "name": "unshield_request_emitted",
      "passed": true,
      "detail": "unwrapRequestId=0x48a9dfb550da296b3aadc05314dab68082f4d607bdff00000000000000610500"
    },
    {
      "name": "onchain_payees_registered",
      "passed": true,
      "detail": "payees=2"
    },
    {
      "name": "onchain_income_proofs_count",
      "passed": true,
      "detail": "nextIncomeProofId=1"
    },
    {
      "name": "income_proof_kms_finalized",
      "passed": true,
      "detail": "proofId=0 verified=true attestedPassed=true threshold=3000_000000 ($3,000)"
    },
    {
      "name": "plain_usdc_received_after_unshield",
      "passed": true,
      "detail": "USDCMock.balanceOf(0xbc1a229D92197622641cf715359f98563471c1A3)=1000000000 ($1,000.00 plain USDCMock released)"
    }
  ],
  "summary": {
    "totalTransactions": 17,
    "allSucceeded": true,
    "allChecksPassed": true,
    "employerStartTbnb": "0.0993523521",
    "employerEndTbnb": "0.090722866500000000"
  }
} as const;
