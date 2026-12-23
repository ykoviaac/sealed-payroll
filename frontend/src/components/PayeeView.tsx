import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { useEncrypt, useGrantPermit, useDecryptValues } from "@zama-fhe/react-sdk";
import {
  CUSDC_MOCK_ADDRESS,
  PAYROLL_TREASURY_ABI,
  ZERO_ADDRESS,
  formatUSDC,
  parseUSDC,
} from "../config/contracts";
import type { SimState } from "../sim/simulator";

interface PayeeViewProps {
  mode: "sim" | "live";
  treasuryAddress: Address;
  sim: SimState;
  onSimPay: (payeeId: string, amount: bigint, actor: string) => void;
}

export function PayeeView({ mode, treasuryAddress, sim, onSimPay }: PayeeViewProps) {
  const { address } = useAccount();
  const { mutateAsync: grantPermit, isPending: isGranting } = useGrantPermit();
  const encrypt = useEncrypt();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();

  const [activePayeeId, setActivePayeeId] = useState(sim.payees[0]?.id ?? "alice");
  const [simDecrypted, setSimDecrypted] = useState<Record<string, boolean>>({});
  const [reqAmount, setReqAmount] = useState("600");
  const [status, setStatus] = useState("");

  const simPayee = sim.payees.find((p) => p.id === activePayeeId) ?? sim.payees[0];
  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;

  const { data: livePolicy } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "getPayeePolicy",
    args: address ? [address] : undefined,
    query: { enabled: mode === "live" && treasuryReady && Boolean(address) },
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
      setStatus("Deploy PayrollTreasury and configure VITE_TREASURY_ADDRESS first.");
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
      setStatus("Connect wallet and configure VITE_TREASURY_ADDRESS first.");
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
      setStatus(`Encrypted payout request submitted: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const isRevealed = Boolean(simDecrypted[simPayee.id]);

  return (
    <div className="panel-grid">
      <section className="card">
        <div className="card-header">
          <h2>Payee Self-Decryption (EIP-712 Permit)</h2>
          <span className="badge badge-lock">Own Handles Only</span>
        </div>
        {mode === "sim" && (
          <label>
            Act As Payee
            <select value={activePayeeId} onChange={(e) => setActivePayeeId(e.target.value)}>
              {sim.payees.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="muted">
          Payees can decrypt only their own <code>cap</code>, <code>spent</code>, and{" "}
          <code>lastPaid</code> ciphertexts. Attempting to decrypt another teammate&apos;s handle is
          rejected by the Zama ACL contract.
        </p>

        <div className="handle-list">
          <div className="handle-item">
            <span>Cap Handle</span>
            <code className="mono">{simPayee.capHandle.slice(0, 22)}...</code>
            <strong>{isRevealed ? formatUSDC(simPayee.cap) : "••••••••"}</strong>
          </div>
          <div className="handle-item">
            <span>Period Spent Handle</span>
            <code className="mono">{simPayee.spentHandle.slice(0, 22)}...</code>
            <strong>{isRevealed ? formatUSDC(simPayee.spent) : "••••••••"}</strong>
          </div>
          <div className="handle-item">
            <span>Last Payout Handle</span>
            <code className="mono">{simPayee.lastPaidHandle.slice(0, 22)}...</code>
            <strong>{isRevealed ? formatUSDC(simPayee.lastPaid) : "••••••••"}</strong>
          </div>
          <div className="handle-item">
            <span>cUSDC Wallet Balance</span>
            <code className="mono">ERC-7984</code>
            <strong>{isRevealed ? formatUSDC(simPayee.balance) : "••••••••"}</strong>
          </div>
        </div>

        <button
          className="btn btn-primary"
          onClick={handleSignPermitAndDecrypt}
          disabled={isGranting}
        >
          Sign EIP-712 Permit &amp; Decrypt My Policy
        </button>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Submit Encrypted Payout Request</h2>
          <span className="badge badge-accent">Human or AI Agent</span>
        </div>
        <p className="muted">
          Contractors or AI agent wallets can submit an encrypted payout request on-chain. When the
          employer or keeper calls <code>approvePayoutRequest()</code>, the cap is checked
          homomorphically on ciphertext.
        </p>
        <div className="inline-group">
          <label>
            Requested Amount (cUSDC)
            <input
              type="number"
              min="0"
              step="50"
              value={reqAmount}
              onChange={(e) => setReqAmount(e.target.value)}
            />
          </label>
          <button
            className="btn btn-primary"
            onClick={handleSubmitPayoutRequest}
            disabled={encrypt.isPending || isWriting}
          >
            Submit Encrypted Request
          </button>
        </div>
        {status && <div className="status-banner">{status}</div>}
      </section>
    </div>
  );
}
