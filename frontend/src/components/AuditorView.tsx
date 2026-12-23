import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { useDecryptValues, useGrantPermit } from "@zama-fhe/react-sdk";
import {
  PAYROLL_TREASURY_ABI,
  ZERO_ADDRESS,
  formatUSDC,
  isValidAddress,
} from "../config/contracts";
import type { SimState } from "../sim/simulator";

interface AuditorViewProps {
  mode: "sim" | "live";
  treasuryAddress: Address;
  sim: SimState;
}

export function AuditorView({ mode, treasuryAddress, sim }: AuditorViewProps) {
  const { address } = useAccount();
  const { mutateAsync: grantPermit, isPending: isGranting } = useGrantPermit();

  const [selectedPayeeId, setSelectedPayeeId] = useState(sim.payees[0]?.id ?? "alice");
  const [livePayeeAddr, setLivePayeeAddr] = useState("");
  const [attempted, setAttempted] = useState<Record<string, "granted" | "denied">>({});
  const [liveStatus, setLiveStatus] = useState("");

  const target = sim.payees.find((p) => p.id === selectedPayeeId) ?? sim.payees[0];
  const result = attempted[target.id];

  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;
  const validLivePayee = isValidAddress(livePayeeAddr);

  const { data: liveIsAuditor } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "isAuditorForPayee",
    args: validLivePayee && address ? [livePayeeAddr.trim() as Address, address] : undefined,
    query: { enabled: mode === "live" && treasuryReady && validLivePayee && Boolean(address) },
  });

  const { data: livePolicy } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "getPayeePolicy",
    args: validLivePayee ? [livePayeeAddr.trim() as Address] : undefined,
    query: { enabled: mode === "live" && treasuryReady && validLivePayee },
  });

  const liveHandles =
    mode === "live" && treasuryReady && livePolicy && liveIsAuditor
      ? [
          { encryptedValue: livePolicy[0], contractAddress: treasuryAddress },
          { encryptedValue: livePolicy[1], contractAddress: treasuryAddress },
          { encryptedValue: livePolicy[2], contractAddress: treasuryAddress },
        ]
      : [];

  const liveDecrypt = useDecryptValues(liveHandles, {
    enabled: false,
  });

  function handleSimInspect() {
    setAttempted((prev) => ({
      ...prev,
      [target.id]: target.auditorGranted ? "granted" : "denied",
    }));
  }

  async function handleLiveDecrypt() {
    if (!address || !treasuryReady || !validLivePayee) {
      setLiveStatus("Connect auditor wallet, configure VITE_TREASURY_ADDRESS, and enter a 0x payee address.");
      return;
    }
    if (!liveIsAuditor) {
      setLiveStatus("ACL Access Denied: Connected wallet is not granted auditor access for this payee.");
      return;
    }
    try {
      setLiveStatus("Signing EIP-712 auditor permit for PayrollTreasury...");
      await grantPermit([treasuryAddress]);
      await liveDecrypt.refetch();
      setLiveStatus("Decrypted authorized payee handles via Zama Relayer.");
    } catch (err) {
      setLiveStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const clearCap = livePolicy ? liveDecrypt.data?.[livePolicy[0]] : undefined;
  const clearSpent = livePolicy ? liveDecrypt.data?.[livePolicy[1]] : undefined;
  const clearLastPaid = livePolicy ? liveDecrypt.data?.[livePolicy[2]] : undefined;

  return (
    <div className="panel-grid">
      <section className="card card-wide">
        <div className="card-header">
          <h2>Selective Auditor Disclosure (Per-Payee FHE.allow)</h2>
          <span className="badge badge-lock">Scoped Compliance</span>
        </div>
        <p className="muted">
          The employer grants an external auditor read-only access to a <strong>single payee</strong>{" "}
          via <code>grantAuditorAccess(payee, auditor)</code> (calling <code>FHE.allow</code> on that
          payee&apos;s <code>cap</code>, <code>spent</code>, and <code>lastPaid</code> handles).
          Every other payee remains cryptographically inaccessible.
        </p>

        {mode === "sim" ? (
          <>
            <div className="inline-group">
              <label>
                Select Payee to Audit
                <select value={selectedPayeeId} onChange={(e) => setSelectedPayeeId(e.target.value)}>
                  {sim.payees.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.auditorGranted ? "ACL Granted" : "No ACL Grant"}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn btn-primary" onClick={handleSimInspect}>
                Attempt Auditor Decryption
              </button>
            </div>

            {result === "granted" && (
              <div className="audit-box audit-granted">
                <h3>ACL Authorized — Decrypted Policy for {target.label}</h3>
                <div className="metric-row">
                  <div className="metric">
                    <span className="metric-label">Encrypted Cap</span>
                    <strong>{formatUSDC(target.cap)}</strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">Period Spent</span>
                    <strong>{formatUSDC(target.spent)}</strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">Last Paid</span>
                    <strong>{formatUSDC(target.lastPaid)}</strong>
                  </div>
                </div>
                <p className="small muted">
                  Note: Revoking an auditor stops ACL grants on future handles; FHEVM ACL grants on
                  historical ciphertext handles are permanent by protocol design.
                </p>
              </div>
            )}

            {result === "denied" && (
              <div className="audit-box audit-denied">
                <h3>ACL Access Denied — Cannot Decrypt {target.label}</h3>
                <p>
                  Zama ACL contract (<code>0x9Adac8...ac36</code>) rejected user decryption because{" "}
                  <code>isAuditorForPayee[{target.address.slice(0, 10)}...][auditor] == false</code>.
                  Zero salary or budget data leaked.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="inline-group">
              <label>
                Payee EVM Address to Audit (0x...)
                <input
                  type="text"
                  placeholder="0x..."
                  value={livePayeeAddr}
                  onChange={(e) => setLivePayeeAddr(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                onClick={handleLiveDecrypt}
                disabled={isGranting || liveDecrypt.isFetching}
              >
                Sign Permit &amp; Decrypt Payee Policy
              </button>
            </div>

            {validLivePayee && address && (
              <div className={`audit-box ${liveIsAuditor ? "audit-granted" : "audit-denied"}`}>
                <h3>
                  {liveIsAuditor
                    ? "On-Chain ACL Status: Authorized Auditor"
                    : "On-Chain ACL Status: Not Authorized (Access Denied)"}
                </h3>
                {liveIsAuditor && livePolicy && (
                  <div className="metric-row">
                    <div className="metric">
                      <span className="metric-label">Encrypted Cap</span>
                      <strong>
                        {typeof clearCap === "bigint" ? formatUSDC(clearCap) : "Sign permit to decrypt"}
                      </strong>
                    </div>
                    <div className="metric">
                      <span className="metric-label">Period Spent</span>
                      <strong>
                        {typeof clearSpent === "bigint" ? formatUSDC(clearSpent) : "Sign permit to decrypt"}
                      </strong>
                    </div>
                    <div className="metric">
                      <span className="metric-label">Last Paid</span>
                      <strong>
                        {typeof clearLastPaid === "bigint"
                          ? formatUSDC(clearLastPaid)
                          : "Sign permit to decrypt"}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            {liveStatus && <div className="status-banner">{liveStatus}</div>}
          </>
        )}
      </section>
    </div>
  );
}
