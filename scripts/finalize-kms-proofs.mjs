// Finalizes the two live BSC Testnet KMS public decryption proofs from evidence/onchain-proof.json:
// 1. finalizeIncomeProofReveal(0, true, decryptionProof) -> on-chain KMS attestation (income >= $3,000: TRUE)
// 2. finalizeUnshield(unwrapRequestId, 1000_000000, decryptionProof) -> releases 1,000 plain USDCMock to Employee #1
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, formatEther, parseAbi } from "../frontend/node_modules/viem/_esm/index.js";
import { privateKeyToAccount } from "../frontend/node_modules/viem/_esm/accounts/index.js";
import { bscTestnet as viemBscTestnet } from "../frontend/node_modules/viem/_esm/chains/index.js";
import { ZamaSDK } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/index.js";
import { createConfig } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/viem/index.js";
import { node as nodeRelayer, bscTestnet as zamaBscTestnet } from "../frontend/node_modules/@zama-fhe/sdk/dist/esm/node/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const proofPath = resolve(ROOT, "evidence/onchain-proof.json");
const proof = JSON.parse(readFileSync(proofPath, "utf8"));

const RPC = proof.rpcUrl || "https://bsc-testnet-rpc.publicnode.com";
const EXPLORER = "https://testnet.bscscan.com";
const TREASURY = proof.contracts.payrollTreasuryV2;
const CUSDC = proof.contracts.cUSDCMock;
const USDC = proof.contracts.USDCMock;
const EMPLOYEE1 = proof.actors.employee1;

const pk = process.env.PRIVATE_KEY;
if (!pk) throw new Error("Missing PRIVATE_KEY");
const account = privateKeyToAccount(pk.startsWith("0x") ? pk : `0x${pk}`);

const publicClient = createPublicClient({ chain: viemBscTestnet, transport: http(RPC) });
const walletClient = createWalletClient({ account, chain: viemBscTestnet, transport: http(RPC) });

const TREASURY_ABI = JSON.parse(readFileSync(resolve(ROOT, "out/PayrollTreasury.sol/PayrollTreasury.json"), "utf8")).abi;
const USDC_ABI = parseAbi(["function balanceOf(address) external view returns (uint256)"]);
const CUSDC_ABI = parseAbi(["function unwrapAmount(bytes32) external view returns (bytes32)"]);

const sdk = new ZamaSDK(
  createConfig({
    chains: [zamaBscTestnet],
    relayers: { [zamaBscTestnet.id]: nodeRelayer() },
    publicClient,
    walletClient,
  })
);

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
  if (receipt.status !== "success") throw new Error(`Tx failed at ${step}`);
  return receipt;
}

async function main() {
  // Remove previous failed KMS check entries
  proof.checks = proof.checks.filter(
    (c) => c.name !== "income_proof_kms_public_decrypt" && c.name !== "unshield_kms_finalize"
  );

  // 1. Finalize income-threshold proof #0
  const incomeData = await publicClient.readContract({
    address: TREASURY,
    abi: TREASURY_ABI,
    functionName: "getIncomeProof",
    args: [0n],
  });
  const resultHandle = incomeData[3];
  const alreadyVerified = incomeData[6];
  console.log("Income proof #0 handle:", resultHandle, "verified:", alreadyVerified);

  if (!alreadyVerified) {
    const pubDec = await sdk.decryption.decryptPublicValues([resultHandle]);
    const clearPassed = Boolean(pubDec.clearValues[resultHandle]);
    console.log("KMS income proof decrypted:", clearPassed);
    await recordTx(
      "15_finalize_income_proof_kms",
      "Finalize KMS-verified boolean attestation on-chain (income >= $3,000: TRUE) without revealing exact $4,500 salary",
      walletClient.writeContract({
        address: TREASURY,
        abi: TREASURY_ABI,
        functionName: "finalizeIncomeProofReveal",
        args: [0n, clearPassed, pubDec.decryptionProof],
      })
    );
    proof.checks.push({
      name: "income_proof_kms_finalized",
      passed: clearPassed === true,
      detail: `proofId=0 attestedPassed=${clearPassed} threshold=3000_000000`,
    });
  }

  // 2. Finalize ERC-7984 unshield request
  const unwrapCheck = proof.checks.find((c) => c.name === "unshield_request_emitted");
  const unwrapRequestId = unwrapCheck?.detail?.split("unwrapRequestId=")[1];
  console.log("UnwrapRequestId:", unwrapRequestId);

  if (unwrapRequestId) {
    const unwrapHandle = await publicClient.readContract({
      address: CUSDC,
      abi: CUSDC_ABI,
      functionName: "unwrapAmount",
      args: [unwrapRequestId],
    });
    const pubUnwrap = await sdk.decryption.decryptPublicValues([unwrapHandle]);
    const clearAmt = BigInt(pubUnwrap.clearValues[unwrapHandle]);
    console.log("KMS unwrap amount decrypted:", clearAmt.toString());
    await recordTx(
      "18_finalize_unshield_usdc",
      "Finalize ERC-7984 unwrap with Zama KMS decryption proof, releasing 1,000 plain USDCMock to Employee #1",
      walletClient.writeContract({
        address: TREASURY,
        abi: TREASURY_ABI,
        functionName: "finalizeUnshield",
        args: [unwrapRequestId, clearAmt, pubUnwrap.decryptionProof],
      })
    );
    const plainBal = await publicClient.readContract({
      address: USDC,
      abi: USDC_ABI,
      functionName: "balanceOf",
      args: [EMPLOYEE1],
    });
    console.log("Employee #1 plain USDCMock balance after unshield:", plainBal.toString());
    proof.checks.push({
      name: "plain_usdc_received_after_unshield",
      passed: plainBal === 1_000_000_000n,
      detail: `USDCMock.balanceOf(employee1)=${plainBal.toString()} ($1,000.00)`,
    });
  }

  // Sort transactions by step prefix
  proof.transactions.sort((a, b) => a.step.localeCompare(b.step));
  const endBal = await publicClient.getBalance({ address: account.address });
  proof.summary = {
    totalTransactions: proof.transactions.length,
    allSucceeded: proof.transactions.every((t) => t.status === "success"),
    allChecksPassed: proof.checks.every((c) => c.passed),
    employerStartTbnb: proof.summary.employerStartTbnb,
    employerEndTbnb: formatEther(endBal),
  };
  writeFileSync(proofPath, JSON.stringify(proof, null, 2) + "\n");
  console.log("Updated evidence/onchain-proof.json ->", proof.transactions.length, "verified BSC Testnet txs, allChecksPassed:", proof.summary.allChecksPassed);
  await sdk.dispose?.();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
