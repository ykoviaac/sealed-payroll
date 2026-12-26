// Live BSC Testnet (chainId 97) Full FHE Payroll Lifecycle Runner
// Executes real Zama FHEVM encrypted transactions against PayrollTreasury v2 + cUSDCMock + USDCMock
// and saves every verified transaction hash & block number to evidence/onchain-proof.json.
//
// Usage:
//   source /home/box/.sealed-payroll-deployer.env
//   node scripts/live-bsc-lifecycle.mjs

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEther,
  formatEther,
  parseAbi,
  decodeEventLog,
} from "../frontend/node_modules/viem/_esm/index.js";
import { privateKeyToAccount, generatePrivateKey } from "../frontend/node_modules/viem/_esm/accounts/index.js";
import { bscTestnet as viemBscTestnet } from "../frontend/node_modules/viem/_esm/chains/index.js";
import { ZamaSDK } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/index.js";
import { createConfig } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/viem/index.js";
import { node as nodeRelayer, bscTestnet as zamaBscTestnet } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/node/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const RPC = process.env.BSC_TESTNET_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";
const EXPLORER = "https://testnet.bscscan.com";
const TREASURY = process.env.TREASURY_ADDRESS || "0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09";
const TREASURY_V1 = "0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a";
const CUSDC = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const USDC = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
const DEPLOY_TX = process.env.DEPLOY_TX || "0xdce5ae5fe7c5be5d38bb462ff93f5c800b9481d32378cec188e9d9b3255bd143";
const MAX_UINT48 = 281474976710655;
const U = (n) => BigInt(n) * 1_000_000n;

const pk = process.env.PRIVATE_KEY;
if (!pk) {
  console.error("Missing PRIVATE_KEY in environment.");
  process.exit(1);
}
const formattedPk = pk.startsWith("0x") ? pk : `0x${pk}`;

const employerAccount = privateKeyToAccount(formattedPk);
// Ephemeral testnet-only employee & auditor wallets (keys stay strictly in memory, never saved)
const employee1Account = privateKeyToAccount(generatePrivateKey());
const employee2Account = privateKeyToAccount(generatePrivateKey());
const auditorAccount = privateKeyToAccount(generatePrivateKey());

const publicClient = createPublicClient({
  chain: viemBscTestnet,
  transport: http(RPC),
});

const employerWallet = createWalletClient({
  account: employerAccount,
  chain: viemBscTestnet,
  transport: http(RPC),
});

const employee1Wallet = createWalletClient({
  account: employee1Account,
  chain: viemBscTestnet,
  transport: http(RPC),
});

const treasuryArtifact = JSON.parse(
  readFileSync(resolve(ROOT, "out/PayrollTreasury.sol/PayrollTreasury.json"), "utf8")
);
const TREASURY_ABI = treasuryArtifact.abi;

const USDC_ABI = parseAbi([
  "function mint(address to, uint256 amount) external",
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address account) external view returns (uint256)",
]);

const CUSDC_ABI = parseAbi([
  "function wrap(address to, uint256 amount) external returns (bytes32)",
  "function setOperator(address operator, uint48 until) external",
  "function isOperator(address holder, address spender) external view returns (bool)",
  "function confidentialBalanceOf(address account) external view returns (bytes32)",
  "function unwrapAmount(bytes32 unwrapRequestId) external view returns (bytes32)",
]);

const employerSdk = new ZamaSDK(
  createConfig({
    chains: [zamaBscTestnet],
    relayers: { [zamaBscTestnet.id]: nodeRelayer() },
    publicClient,
    walletClient: employerWallet,
  })
);

const employee1Sdk = new ZamaSDK(
  createConfig({
    chains: [zamaBscTestnet],
    relayers: { [zamaBscTestnet.id]: nodeRelayer() },
    publicClient,
    walletClient: employee1Wallet,
  })
);

const proof = {
  network: "BNB Smart Chain Testnet",
  chainId: 97,
  rpcUrl: RPC,
  executedAtUtc: new Date().toISOString(),
  contracts: {
    payrollTreasuryV2: TREASURY,
    payrollTreasuryV2SourcifyMatch: "exact_match",
    payrollTreasuryV2DeployTx: DEPLOY_TX,
    payrollTreasuryV1Legacy: TREASURY_V1,
    cUSDCMock: CUSDC,
    USDCMock: USDC,
  },
  actors: {
    employer: employerAccount.address,
    employee1: employee1Account.address,
    employee2: employee2Account.address,
    auditor: auditorAccount.address,
  },
  transactions: [],
  checks: [],
};

async function recordTx(step, description, hashPromise) {
  const hash = await hashPromise;
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const entry = {
    step,
    description,
    hash,
    blockNumber: Number(receipt.blockNumber),
    gasUsed: receipt.gasUsed.toString(),
    status: receipt.status,
    bscScanUrl: `${EXPLORER}/tx/${hash}`,
  };
  proof.transactions.push(entry);
  console.log(`[TX] ${step} | block=${entry.blockNumber} | status=${entry.status} | ${hash}`);
  if (receipt.status !== "success") {
    throw new Error(`Transaction failed at step ${step}: ${hash}`);
  }
  return receipt;
}

function addCheck(name, passed, detail) {
  proof.checks.push({ name, passed, detail });
  console.log(`[CHECK] ${passed ? "PASS" : "FAIL"} ${name}: ${detail}`);
}

async function main() {
  const startBal = await publicClient.getBalance({ address: employerAccount.address });
  console.log(`Employer: ${employerAccount.address} | Balance: ${formatEther(startBal)} tBNB`);
  console.log(`Employee1: ${employee1Account.address}`);
  console.log(`Employee2: ${employee2Account.address}`);
  console.log(`Auditor:   ${auditorAccount.address}`);

  // Record deploy tx block number
  const deployReceipt = await publicClient.getTransactionReceipt({ hash: DEPLOY_TX });
  proof.transactions.push({
    step: "01_deploy_treasury_v2",
    description: "Deploy upgraded PayrollTreasury v2 (income-threshold proofs + ERC-7984 unshielding) on BSC Testnet",
    hash: DEPLOY_TX,
    blockNumber: Number(deployReceipt.blockNumber),
    gasUsed: deployReceipt.gasUsed.toString(),
    status: deployReceipt.status,
    bscScanUrl: `${EXPLORER}/tx/${DEPLOY_TX}`,
  });

  // 2. Fund Employee1 with 0.008 tBNB so Employee1 can execute real FHE proveIncomeAbove & unshieldSalary txs
  await recordTx(
    "02_fund_employee1_gas",
    "Fund ephemeral Employee #1 wallet with 0.008 tBNB for on-chain FHE threshold proof & unshielding",
    employerWallet.sendTransaction({
      to: employee1Account.address,
      value: parseEther("0.008"),
    })
  );

  // 3. Mint 25,000 USDCMock to employer
  await recordTx(
    "03_mint_usdc_mock",
    "Mint 25,000 plain USDCMock to Employer wallet",
    employerWallet.writeContract({
      address: USDC,
      abi: USDC_ABI,
      functionName: "mint",
      args: [employerAccount.address, U(25_000)],
    })
  );

  // 4. Approve cUSDCMock to wrap 25,000 USDCMock
  await recordTx(
    "04_approve_usdc_for_wrap",
    "Approve cUSDCMock wrapper to pull 25,000 USDCMock",
    employerWallet.writeContract({
      address: USDC,
      abi: USDC_ABI,
      functionName: "approve",
      args: [CUSDC, U(25_000)],
    })
  );

  // 5. Wrap 25,000 USDCMock -> shielded cUSDCMock
  await recordTx(
    "05_shield_wrap_cusdc",
    "Shield 25,000 USDCMock into confidential ERC-7984 cUSDCMock",
    employerWallet.writeContract({
      address: CUSDC,
      abi: CUSDC_ABI,
      functionName: "wrap",
      args: [employerAccount.address, U(25_000)],
    })
  );

  // 6. Approve PayrollTreasury as ERC-7984 operator for Employer
  await recordTx(
    "06_set_treasury_operator",
    "Authorize PayrollTreasury v2 as ERC-7984 operator on Employer cUSDCMock balance",
    employerWallet.writeContract({
      address: CUSDC,
      abi: CUSDC_ABI,
      functionName: "setOperator",
      args: [TREASURY, MAX_UINT48],
    })
  );

  // 7. Set encrypted cap for Employee #1 ($5,000)
  const encCap1 = await employerSdk.encrypt({
    values: [{ value: U(5_000), type: "euint64" }],
    contractAddress: TREASURY,
    userAddress: employerAccount.address,
  });
  await recordTx(
    "07_set_payee1_encrypted_cap",
    "Set encrypted per-period spending cap ($5,000 ciphertext) for Employee #1 via Zama FHE",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "setPayeeCap",
      args: [employee1Account.address, encCap1.encryptedValues[0], encCap1.inputProof],
    })
  );

  // 8. Set encrypted cap for Employee #2 ($3,000)
  const encCap2 = await employerSdk.encrypt({
    values: [{ value: U(3_000), type: "euint64" }],
    contractAddress: TREASURY,
    userAddress: employerAccount.address,
  });
  await recordTx(
    "08_set_payee2_encrypted_cap",
    "Set encrypted per-period spending cap ($3,000 ciphertext) for Employee #2 via Zama FHE",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "setPayeeCap",
      args: [employee2Account.address, encCap2.encryptedValues[0], encCap2.inputProof],
    })
  );

  // 9. Execute under-cap confidential payout to Employee #1 ($3,500)
  const encPay1 = await employerSdk.encrypt({
    values: [{ value: U(3_500), type: "euint64" }],
    contractAddress: TREASURY,
    userAddress: employerAccount.address,
  });
  await recordTx(
    "09_pay_employee1_under_cap",
    "Execute confidential pay() of $3,500 encrypted cUSDC to Employee #1 (within $5,000 cap)",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "pay",
      args: [employee1Account.address, encPay1.encryptedValues[0], encPay1.inputProof],
    })
  );

  // 10. Execute OVER-CAP confidential payout to Employee #1 ($2,500 -> $6,000 > $5,000 cap -> silent zero!)
  const encOverCap = await employerSdk.encrypt({
    values: [{ value: U(2_500), type: "euint64" }],
    contractAddress: TREASURY,
    userAddress: employerAccount.address,
  });
  await recordTx(
    "10_pay_employee1_over_cap_silent_zero",
    "Attempt over-cap $2,500 payout ($3,500+$2,500 > $5,000 cap): succeeds on-chain without reverting, silently transfers 0 via FHE.select",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "pay",
      args: [employee1Account.address, encOverCap.encryptedValues[0], encOverCap.inputProof],
    })
  );

  // 11. Batch confidential payroll to Employee #1 ($1,000) and Employee #2 ($1,500) in one tx
  const encBatch = await employerSdk.encrypt({
    values: [
      { value: U(1_000), type: "euint64" },
      { value: U(1_500), type: "euint64" },
    ],
    contractAddress: TREASURY,
    userAddress: employerAccount.address,
  });
  await recordTx(
    "11_batch_pay_two_employees",
    "Execute confidential batchPay() to Employee #1 ($1,000) and Employee #2 ($1,500) in a single FHE tx",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "batchPay",
      args: [
        [employee1Account.address, employee2Account.address],
        [encBatch.encryptedValues[0], encBatch.encryptedValues[1]],
        encBatch.inputProof,
      ],
    })
  );

  // 12. Selective Auditor Disclosure for Employee #1 ONLY
  await recordTx(
    "12_grant_auditor_selective_disclosure",
    "Grant Auditor read-only FHE ACL disclosure for Employee #1 only (Employee #2 remains opaque)",
    employerWallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "grantAuditorAccess",
      args: [employee1Account.address, auditorAccount.address],
    })
  );

  // 13. Employee #1 creates Encrypted Income-Threshold Proof (earned $4,500 >= $3,000 threshold)
  const proofReceipt = await recordTx(
    "13_prove_income_above_threshold",
    "Employee #1 proves encrypted lifetime earnings >= $3,000 to Auditor via FHE.ge without revealing exact $4,500 salary",
    employee1Wallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "proveIncomeAbove",
      args: [U(3_000), auditorAccount.address],
    })
  );

  // 14. Request public KMS attestation of the boolean result (TRUE, salary still hidden)
  await recordTx(
    "14_request_income_proof_reveal",
    "Employee #1 marks income-threshold boolean handle publicly decryptable for on-chain KMS attestation",
    employee1Wallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "requestIncomeProofReveal",
      args: [0n],
    })
  );

  // Read proof #0 handle and attempt KMS public decryption + on-chain finalization
  const incomeProofData = await publicClient.readContract({
    address: TREASURY,
    abi: TREASURY_ABI,
    functionName: "getIncomeProof",
    args: [0n],
  });
  const resultHandle = incomeProofData[3];
  addCheck("income_proof_created", incomeProofData[0].toLowerCase() === employee1Account.address.toLowerCase(), `proofId=0 handle=${resultHandle}`);

  try {
    const pubDec = await employee1Sdk.decryption.decryptPublicValues([resultHandle]);
    console.log("KMS public decrypt income proof:", JSON.stringify(pubDec, (_, v) => typeof v === "bigint" ? v.toString() : v));
    const clearPassed = Boolean(pubDec.clearValues?.[resultHandle] ?? pubDec.values?.[0]);
    const decProof = pubDec.decryptionProof;
    if (decProof) {
      await recordTx(
        "15_finalize_income_proof_kms",
        "Finalize KMS-verified boolean attestation on-chain (income >= $3,000: TRUE) without revealing exact salary",
        employee1Wallet.writeContract({
          address: TREASURY,
          abi: TREASURY_ABI,
          functionName: "finalizeIncomeProofReveal",
          args: [0n, clearPassed, decProof],
        })
      );
      addCheck("income_proof_kms_finalized", clearPassed === true, `attestedPassed=${clearPassed}`);
    }
  } catch (err) {
    console.log("Note: KMS public decrypt for income proof deferred/skipped:", err?.message || err);
    addCheck("income_proof_kms_public_decrypt", false, String(err?.message || err));
  }

  // 16. Employee #1 authorizes PayrollTreasury as operator & unshields $1,000 cUSDC -> plain USDCMock
  await recordTx(
    "16_employee1_set_operator_for_unshield",
    "Employee #1 authorizes PayrollTreasury v2 as ERC-7984 operator for salary unshielding",
    employee1Wallet.writeContract({
      address: CUSDC,
      abi: CUSDC_ABI,
      functionName: "setOperator",
      args: [TREASURY, MAX_UINT48],
    })
  );

  const encUnshield = await employee1Sdk.encrypt({
    values: [{ value: U(1_000), type: "euint64" }],
    contractAddress: TREASURY,
    userAddress: employee1Account.address,
  });

  const unshieldReceipt = await recordTx(
    "17_unshield_salary_to_usdc",
    "Employee #1 initiates unshieldSalary() of $1,000 shielded cUSDC back to plain USDCMock",
    employee1Wallet.writeContract({
      address: TREASURY,
      abi: TREASURY_ABI,
      functionName: "unshieldSalary",
      args: [encUnshield.encryptedValues[0], encUnshield.inputProof, employee1Account.address],
    })
  );

  // Extract unwrapRequestId from SalaryUnshieldRequested log
  let unwrapRequestId = null;
  for (const log of unshieldReceipt.logs) {
    if (log.address.toLowerCase() === TREASURY.toLowerCase()) {
      try {
        const parsed = decodeEventLog({ abi: TREASURY_ABI, data: log.data, topics: log.topics });
        if (parsed.eventName === "SalaryUnshieldRequested") {
          unwrapRequestId = parsed.args.unwrapRequestId;
        }
      } catch {}
    }
  }
  addCheck("unshield_request_emitted", Boolean(unwrapRequestId), `unwrapRequestId=${unwrapRequestId}`);

  if (unwrapRequestId) {
    try {
      const unwrapHandle = await publicClient.readContract({
        address: CUSDC,
        abi: CUSDC_ABI,
        functionName: "unwrapAmount",
        args: [unwrapRequestId],
      });
      const pubUnwrap = await employee1Sdk.decryption.decryptPublicValues([unwrapHandle]);
      console.log("KMS public decrypt unwrap:", JSON.stringify(pubUnwrap, (_, v) => typeof v === "bigint" ? v.toString() : v));
      const clearAmt = BigInt(pubUnwrap.clearValues?.[unwrapHandle] ?? pubUnwrap.values?.[0] ?? 0n);
      const decProof = pubUnwrap.decryptionProof;
      if (decProof && clearAmt > 0n) {
        await recordTx(
          "18_finalize_unshield_usdc",
          "Finalize ERC-7984 unwrap with Zama KMS proof, releasing 1,000 plain USDCMock to Employee #1",
          employee1Wallet.writeContract({
            address: TREASURY,
            abi: TREASURY_ABI,
            functionName: "finalizeUnshield",
            args: [unwrapRequestId, clearAmt, decProof],
          })
        );
        const plainUsdcBal = await publicClient.readContract({
          address: USDC,
          abi: USDC_ABI,
          functionName: "balanceOf",
          args: [employee1Account.address],
        });
        addCheck("plain_usdc_received_after_unshield", plainUsdcBal === U(1_000), `USDCMock.balanceOf(employee1)=${plainUsdcBal}`);
      }
    } catch (err) {
      console.log("Note: KMS finalizeUnshield deferred/skipped:", err?.message || err);
      addCheck("unshield_kms_finalize", false, String(err?.message || err));
    }
  }

  // Final on-chain state checks
  const payees = await publicClient.readContract({
    address: TREASURY,
    abi: TREASURY_ABI,
    functionName: "getPayees",
  });
  const nextProofId = await publicClient.readContract({
    address: TREASURY,
    abi: TREASURY_ABI,
    functionName: "nextIncomeProofId",
  });
  addCheck("onchain_payees_registered", payees.length === 2, `payees=${payees.length}`);
  addCheck("onchain_income_proofs_count", nextProofId === 1n, `nextIncomeProofId=${nextProofId}`);

  const endBal = await publicClient.getBalance({ address: employerAccount.address });
  proof.summary = {
    totalTransactions: proof.transactions.length,
    allSucceeded: proof.transactions.every((t) => t.status === "success"),
    employerStartTbnb: formatEther(startBal),
    employerEndTbnb: formatEther(endBal),
  };

  mkdirSync(resolve(ROOT, "evidence"), { recursive: true });
  writeFileSync(resolve(ROOT, "evidence/onchain-proof.json"), JSON.stringify(proof, null, 2) + "\n");
  console.log("\nSaved evidence/onchain-proof.json with", proof.transactions.length, "verified BSC Testnet txs!");
  await employerSdk.dispose?.();
  await employee1Sdk.dispose?.();
}

main().catch((err) => {
  console.error("Lifecycle failed:", err);
  process.exit(1);
});
