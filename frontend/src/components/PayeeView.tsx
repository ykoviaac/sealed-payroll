import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { useEncrypt, useGrantPermit, useDecryptValues } from "@zama-fhe/react-sdk";
import {
  BSCSCAN_TESTNET_URL,
  CUSDC_MOCK_ADDRESS,
  ERC7984_ABI,
  PAYROLL_TREASURY_ABI,
  USDC_MOCK_ABI,
  USDC_MOCK_ADDRESS,
  ZERO_ADDRESS,
  formatUSDC,
  isValidAddress,
  parseUSDC,
} from "../config/contracts";
import type { SimState } from "../sim/simulator";

interface PayeeViewProps {
  mode: "sim" | "live";
  treasuryAddress: Address;
  sim: SimState;
  onSimPay: (payeeId: string, amount: bigint, actor: string) => void;
  onSimProveIncome: (payeeId: string, threshold: bigint, verifierLabel: string) => void;
  onSimUnshield: (payeeId: string, amount: bigint) => void;
}

export function PayeeView({
  mode,
  treasuryAddress,
  sim,
  onSimPay,
  onSimProveIncome,
  onSimUnshield,
}: PayeeViewProps) {
  const { address } = useAccount();
  const { mutateAsync: grantPermit, isPending: isGranting } = useGrantPermit();
  const encrypt = useEncrypt();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();

  const [activePayeeId, setActivePayeeId] = useState(sim.payees[0]?.id ?? "alice");
  const [simDecrypted, setSimDecrypted] = useState<Record<string, boolean>>({});
  const [reqAmount, setReqAmount] = useState("600");
  const [thresholdInput, setThresholdInput] = useState("3000");
  const [verifierAddr, setVerifierAddr] = useState("");
  const [unshieldInput, setUnshieldInput] = useState("1000");
  const [status, setStatus] = useState("");
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  const simPayee = sim.payees.find((p) => p.id === activePayeeId) ?? sim.payees[0];
  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;

  const { data: livePolicy } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "getPayeePolicy",
    args: address ? [address] : undefined,
    query: { enabled: mode === "live" && treasuryReady && Boolean(address) },
  });

  const { data: livePlainUsdc } = useReadContract({
    address: USDC_MOCK_ADDRESS,
    abi: USDC_MOCK_ABI,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: mode === "live" && Boolean(address) },
  });

  const liveHandles =
    mode === "live" && treasuryReady && livePolicy
      ? [
          { encryptedValue: livePolicy[0], contractAddress: treasuryAddress },
          { encryptedValue: livePolicy[1], contractAddress: treasuryAddress },
          { encryptedValue: livePolicy[2], contractAddress: treasuryAddress },
        ]
      : [];

  const liveDecrypt = useDecryptValues(liveHandles, {
    enabled: mode === "live" && liveHandles.length > 0,
  });

  async function handleSignPermitAndDecrypt() {
    if (mode === "sim") {
      setSimDecrypted((prev) => ({ ...prev, [simPayee.id]: true }));
      setStatus(
        `EIP-712 re-encryption permit signed for ${simPayee.label}. Decrypted own handles client-side.`
      );
      return;
    }
    if (!treasuryReady) {
      setStatus("Configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      setStatus("Requesting single EIP-712 decryption permit for PayrollTreasury & cUSDCMock...");
      await grantPermit([treasuryAddress, CUSDC_MOCK_ADDRESS]);
      await liveDecrypt.refetch();
      setStatus("Permit signed! Your encrypted handles have been decrypted via Zama Relayer.");
    } catch (err) {
      setStatus(`Permit error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleSubmitPayoutRequest() {
    const raw = parseUSDC(reqAmount);
    if (mode === "sim") {
      onSimPay(simPayee.id, raw, `${simPayee.label} (Payout Request -> Approved)`);
      setStatus(
        `Submitted & evaluated encrypted payout request for ${formatUSDC(raw)}. Policy enforced homomorphically.`
      );
      return;
    }
    if (!address || !treasuryReady) {
      setStatus("Connect your BSC Testnet wallet first (or switch to No-Wallet Judge Mode).");
      return;
    }
    try {
      const enc = await encrypt.mutateAsync({
        values: [{ value: raw, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "submitPayoutRequest",
        args: [enc.encryptedValues[0], enc.inputProof],
      });
      setLastTxHash(hash);
      setStatus(`Encrypted payout request submitted on BSC Testnet: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleProveIncomeAbove() {
    const threshold = parseUSDC(thresholdInput);
    if (mode === "sim") {
      onSimProveIncome(simPayee.id, threshold, verifierAddr.trim() || "Landlord / Lender Auditor");
      setStatus(
        `Generated encrypted income-threshold proof (earned >= ${formatUSDC(threshold)}) via FHE.ge — exact salary remains hidden!`
      );
      return;
    }
    if (!address || !treasuryReady) {
      setStatus("Connect your BSC Testnet wallet first (or switch to No-Wallet Judge Mode).");
      return;
    }
    const verifier = isValidAddress(verifierAddr) ? (verifierAddr.trim() as Address) : ZERO_ADDRESS;
    try {
      setStatus("Submitting proveIncomeAbove(threshold, verifier) on BSC Testnet...");
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "proveIncomeAbove",
        args: [threshold, verifier],
      });
      setLastTxHash(hash);
      setStatus(`Encrypted income-threshold proof created on BSC Testnet: ${hash}`);
    } catch (err) {
      setStatus(`Income proof error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleApproveUnshieldOperator() {
    if (mode === "sim") {
      setStatus("Judge Mode: PayrollTreasury already authorized as ERC-7984 operator.");
      return;
    }
    if (!address || !treasuryReady) {
      setStatus("Connect your BSC Testnet wallet first.");
      return;
    }
    try {
      setStatus("Authorizing PayrollTreasury as ERC-7984 operator for unshielding...");
      const hash = await writeContractAsync({
        address: CUSDC_MOCK_ADDRESS,
        abi: ERC7984_ABI,
        functionName: "setOperator",
        args: [treasuryAddress, 281474976710655],
      });
      setLastTxHash(hash);
      setStatus(`Operator approved for unshielding: ${hash}`);
    } catch (err) {
      setStatus(`Operator error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleUnshieldSalary() {
    const raw = parseUSDC(unshieldInput);
    if (mode === "sim") {
      onSimUnshield(simPayee.id, raw);
      setStatus(`Unshielded ${formatUSDC(raw)} confidential cUSDC back into plain USDCMock!`);
      return;
    }
    if (!address || !treasuryReady) {
      setStatus("Connect your BSC Testnet wallet first (or switch to No-Wallet Judge Mode).");
      return;
    }
    try {
      setStatus("Encrypting unshield amount via Zama FHE SDK...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: raw, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      setStatus("Submitting unshieldSalary() to unwrap cUSDCMock -> plain USDCMock...");
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "unshieldSalary",
        args: [enc.encryptedValues[0], enc.inputProof, address],
      });
      setLastTxHash(hash);
      setStatus(`Unshield submitted! Zama KMS finalizes unwrap into plain USDCMock: ${hash}`);
    } catch (err) {
      setStatus(`Unshield error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const isDecrypted = Boolean(simDecrypted[simPayee.id]);
  const payeeProofs = sim.incomeProofs.filter((p) => p.payeeId === simPayee.id);

  return (
    <div className="stack">
      <div className="card">
        <h2>Payee Self-Decryption &amp; Payslip</h2>
        <p className="muted">
          Each payee can decrypt only their own encrypted cap, period spent, last payout, and cUSDC
          balance. Cross-payee decryption is blocked by Zama FHEVM ACL.
        </p>

        {mode === "sim" && (
          <div className="inline-group" style={{ marginBottom: "0.75rem" }}>
            <label>
              Active Judge Persona
              <select value={activePayeeId} onChange={(e) => setActivePayeeId(e.target.value)}>
                {sim.payees.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.role})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="inline-group">
          <button className="btn btn-primary" onClick={handleSignPermitAndDecrypt} disabled={isGranting}>
            {isGranting ? "Signing EIP-712 Permit..." : "Sign Permit & Decrypt My Policy"}
          </button>
        </div>

        {mode === "sim" ? (
          <div className="metric-row" style={{ marginTop: "0.85rem" }}>
            <div className="metric">
              <span className="metric-label">My Encrypted Cap</span>
              <strong>{isDecrypted ? formatUSDC(simPayee.cap) : "🔒 Ciphertext"}</strong>
            </div>
            <div className="metric">
              <span className="metric-label">Period Earned</span>
              <strong>{isDecrypted ? formatUSDC(simPayee.spent) : "🔒 Ciphertext"}</strong>
            </div>
            <div className="metric">
              <span className="metric-label">Shielded cUSDC</span>
              <strong>{isDecrypted ? formatUSDC(simPayee.balance) : "🔒 Ciphertext"}</strong>
            </div>
            <div className="metric">
              <span className="metric-label">Unshielded Plain USDCMock</span>
              <strong>{formatUSDC(simPayee.unshieldedUsdc)}</strong>
            </div>
          </div>
        ) : (
          <div className="metric-row" style={{ marginTop: "0.85rem" }}>
            <div className="metric">
              <span className="metric-label">Connected Wallet</span>
              <strong className="mono small">{address ? `${address.slice(0, 8)}...${address.slice(-6)}` : "Not connected"}</strong>
            </div>
            <div className="metric">
              <span className="metric-label">Plain USDCMock Balance</span>
              <strong>{livePlainUsdc !== undefined ? formatUSDC(livePlainUsdc) : "$0.00"}</strong>
            </div>
            <div className="metric">
              <span className="metric-label">Payout Count</span>
              <strong>{livePolicy ? String(livePolicy[5]) : "0"}</strong>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Encrypted Income-Threshold Proof (Landlord / Lender Attestation)</h2>
        <p className="muted">
          Prove <code>lifetimeEarned &gt;= threshold</code> purely on ciphertext via{" "}
          <code>FHE.ge</code>. The landlord or lender learns only <strong>TRUE / FALSE</strong> — never
          your exact salary.
        </p>
        <div className="inline-group">
          <label>
            Threshold (USD)
            <input
              type="text"
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              placeholder="3000"
            />
          </label>
          <label>
            Verifier Address / Label (optional)
            <input
              type="text"
              value={verifierAddr}
              onChange={(e) => setVerifierAddr(e.target.value)}
              placeholder="0x... or Landlord"
            />
          </label>
          <button className="btn btn-primary" onClick={handleProveIncomeAbove} disabled={isWriting}>
            Generate Encrypted Income Proof (FHE.ge)
          </button>
        </div>

        {mode === "sim" && payeeProofs.length > 0 && (
          <div style={{ marginTop: "0.85rem" }}>
            <h4 style={{ marginBottom: "0.4rem" }}>Generated Threshold Proofs ({simPayee.label})</h4>
            {payeeProofs.map((pf) => (
              <div
                key={pf.id}
                style={{
                  padding: "0.55rem 0.75rem",
                  border: "1px solid var(--border, #2a3142)",
                  borderRadius: "8px",
                  marginBottom: "0.45rem",
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                }}
              >
                <span>
                  Proof #{pf.id} &bull; Threshold &ge; <strong>{formatUSDC(pf.threshold)}</strong> &bull;{" "}
                  Verifier: {pf.verifierLabel}
                </span>
                <span style={{ fontWeight: 700, color: pf.passed ? "#4ade80" : "#f87171" }}>
                  {pf.passed ? "PASSED (TRUE — salary hidden)" : "BELOW THRESHOLD (FALSE)"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2>Unshield Confidential cUSDC &rarr; Plain USDCMock</h2>
        <p className="muted">
          Convert shielded ERC-7984 <code>cUSDCMock</code> salary back into standard ERC-20{" "}
          <code>USDCMock</code> via <code>unshieldSalary()</code> + Zama KMS unwrap finalization.
        </p>
        <div className="inline-group">
          <label>
            Unshield Amount (USD)
            <input
              type="text"
              value={unshieldInput}
              onChange={(e) => setUnshieldInput(e.target.value)}
              placeholder="1000"
            />
          </label>
          <button className="btn btn-secondary" onClick={handleApproveUnshieldOperator} disabled={isWriting}>
            1. Approve Operator
          </button>
          <button className="btn btn-primary" onClick={handleUnshieldSalary} disabled={isWriting}>
            2. Unshield to Plain USDCMock
          </button>
        </div>
      </div>

      <div className="card">
        <h2>Submit Encrypted Payout Request (AI Agent / Contractor)</h2>
        <div className="inline-group">
          <label>
            Requested Amount (USD)
            <input
              type="text"
              value={reqAmount}
              onChange={(e) => setReqAmount(e.target.value)}
              placeholder="600"
            />
          </label>
          <button className="btn btn-secondary" onClick={handleSubmitPayoutRequest} disabled={isWriting}>
            Submit Encrypted Payout Request
          </button>
        </div>
      </div>

      {status && (
        <div className="status-box">
          <p>{status}</p>
          {lastTxHash && (
            <a href={`${BSCSCAN_TESTNET_URL}/tx/${lastTxHash}`} target="_blank" rel="noreferrer">
              View on BscScan Testnet &#8599;
            </a>
          )}
        </div>
      )}
    </div>
  );
}
