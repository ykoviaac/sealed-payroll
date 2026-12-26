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

interface ProofReceiptMeta {
  filename: string;
  receiptHash: string;
  json: string;
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function downloadJsonFile(filename: string, json: string) {
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AuditorView({ mode, treasuryAddress, sim }: AuditorViewProps) {
  const { address } = useAccount();
  const { mutateAsync: grantPermit, isPending: isGranting } = useGrantPermit();

  const [selectedPayeeId, setSelectedPayeeId] = useState(sim.payees[0]?.id ?? "alice");
  const [livePayeeAddr, setLivePayeeAddr] = useState("");
  const [attempted, setAttempted] = useState<Record<string, "granted" | "denied">>({});
  const [liveStatus, setLiveStatus] = useState("");
  const [proofMeta, setProofMeta] = useState<ProofReceiptMeta | null>(null);
  const [copiedProof, setCopiedProof] = useState(false);

  const target = sim.payees.find((p) => p.id === selectedPayeeId) ?? sim.payees[0];
  const result = attempted[target.id];

  const [liveProofIdInput, setLiveProofIdInput] = useState("0");
  const liveProofIdBig = BigInt(Math.max(0, parseInt(liveProofIdInput || "0", 10) || 0));
  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;

  const { data: liveIncomeProof } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "getIncomeProof",
    args: [liveProofIdBig],
    query: { enabled: treasuryReady },
  });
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
    setProofMeta(null);
    setCopiedProof(false);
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
      setProofMeta(null);
      setCopiedProof(false);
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

  async function handleExportProofBundle(source: "sim" | "live") {
    const generatedAt = new Date().toISOString();
    const isSim = source === "sim";
    const payeeAddr = isSim ? target.address : livePayeeAddr.trim();
    const auditorAddr = isSim ? "0xAuditor00000000000000000000000000000001" : (address ?? "unconnected");

    const corePayload = {
      schema: "sealed-payroll.selective-disclosure-proof.v1",
      generatedAt,
      mode: isSim ? "interactive-simulation" : "live-bsc-testnet",
      network: {
        name: "BNB Smart Chain Testnet",
        chainId: 97,
      },
      contract: {
        name: "PayrollTreasury",
        address: treasuryAddress,
        bscScanUrl: `https://testnet.bscscan.com/address/${treasuryAddress}`,
        sourcifyUrl: `https://repo.sourcify.dev/97/${treasuryAddress}`,
      },
      zamaFhevm: {
        aclContract: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
        relayer: "https://relayer.testnet.zama.org",
      },
      scope: {
        disclosureType: "single-payee-fhe-allow",
        payeeLabel: isSim ? target.label : undefined,
        payeeAddress: payeeAddr,
        auditorAddress: auditorAddr,
        aclAuthorized: true,
        otherPayeesRedacted: true,
        otherPayeesCountRedacted: isSim ? Math.max(sim.payees.length - 1, 0) : "all-non-scoped-payees",
      },
      disclosedPolicy: isSim
        ? {
            capUsdc: formatUSDC(target.cap),
            spentUsdc: formatUSDC(target.spent),
            lastPaidUsdc: formatUSDC(target.lastPaid),
            handles: {
              capHandle: `sim:euint64:${target.id}:cap`,
              spentHandle: `sim:euint64:${target.id}:spent`,
              lastPaidHandle: `sim:euint64:${target.id}:lastPaid`,
            },
          }
        : {
            capUsdc: typeof clearCap === "bigint" ? formatUSDC(clearCap) : "encrypted-handle-only",
            spentUsdc: typeof clearSpent === "bigint" ? formatUSDC(clearSpent) : "encrypted-handle-only",
            lastPaidUsdc: typeof clearLastPaid === "bigint" ? formatUSDC(clearLastPaid) : "encrypted-handle-only",
            handles: {
              capHandle: livePolicy ? String(livePolicy[0]) : null,
              spentHandle: livePolicy ? String(livePolicy[1]) : null,
              lastPaidHandle: livePolicy ? String(livePolicy[2]) : null,
            },
          },
    };

    const receiptHash = await sha256Hex(JSON.stringify(corePayload));
    const fullBundle = {
      ...corePayload,
      integrity: {
        algorithm: "SHA-256",
        receiptHash,
      },
    };

    const json = JSON.stringify(fullBundle, null, 2) + "\n";
    const shortPayee = payeeAddr.slice(0, 10).toLowerCase();
    const filename = `sealed-payroll-auditor-proof-${shortPayee}.json`;
    setProofMeta({ filename, receiptHash, json });
    setCopiedProof(false);
    downloadJsonFile(filename, json);
  }

  async function handleCopyProof() {
    if (!proofMeta) return;
    try {
      await navigator.clipboard.writeText(proofMeta.json);
      setCopiedProof(true);
    } catch {
      setCopiedProof(false);
    }
  }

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
                <select
                  value={selectedPayeeId}
                  onChange={(e) => {
                    setSelectedPayeeId(e.target.value);
                    setProofMeta(null);
                  }}
                >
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
                <div className="inline-group" style={{ marginTop: "0.75rem" }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => handleExportProofBundle("sim")}
                  >
                    Export Selective-Disclosure Proof Bundle (.json)
                  </button>
                  {proofMeta && (
                    <button className="btn" onClick={handleCopyProof}>
                      {copiedProof ? "Copied Receipt JSON" : "Copy Proof JSON"}
                    </button>
                  )}
                </div>
                {proofMeta && (
                  <p className="small muted" style={{ marginTop: "0.5rem" }}>
                    Downloaded <code>{proofMeta.filename}</code> · SHA-256:{" "}
                    <code>{proofMeta.receiptHash.slice(0, 20)}...</code> (other{" "}
                    {Math.max(sim.payees.length - 1, 0)} payees cryptographically omitted).
                  </p>
                )}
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
                  onChange={(e) => {
                    setLivePayeeAddr(e.target.value);
                    setProofMeta(null);
                  }}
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
                  <>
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
                    <div className="inline-group" style={{ marginTop: "0.75rem" }}>
                      <button
                        className="btn btn-primary"
                        onClick={() => handleExportProofBundle("live")}
                      >
                        Export Selective-Disclosure Proof Bundle (.json)
                      </button>
                      {proofMeta && (
                        <button className="btn" onClick={handleCopyProof}>
                          {copiedProof ? "Copied Receipt JSON" : "Copy Proof JSON"}
                        </button>
                      )}
                    </div>
                    {proofMeta && (
                      <p className="small muted" style={{ marginTop: "0.5rem" }}>
                        Downloaded <code>{proofMeta.filename}</code> · SHA-256:{" "}
                        <code>{proofMeta.receiptHash.slice(0, 20)}...</code> (scoped to this payee only).
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {liveStatus && <div className="status-banner">{liveStatus}</div>}
          </>
        )}
      </section>
      <div className="card" style={{ marginTop: "1rem" }}>
        <h2>Income-Threshold Proof Verifier (Landlord / Lender View)</h2>
        <p className="muted">
          Inspect on-chain KMS-verified income-threshold attestations on BSC Testnet (Proof #0 is live)
          without ever learning the employee&apos;s exact salary.
        </p>

        <div className="inline-group" style={{ marginBottom: "0.75rem" }}>
          <label>
            Live BSC Testnet Proof ID
            <input
              type="number"
              min="0"
              value={liveProofIdInput}
              onChange={(e) => setLiveProofIdInput(e.target.value)}
            />
          </label>
        </div>

        {liveIncomeProof && (
          <div className="audit-box audit-granted">
            <h3>Live BSC Testnet Proof #{liveProofIdBig.toString()}</h3>
            <div className="metric-row">
              <div className="metric">
                <span className="metric-label">Employee</span>
                <strong className="mono small">{liveIncomeProof[0].slice(0, 10)}...{liveIncomeProof[0].slice(-6)}</strong>
              </div>
              <div className="metric">
                <span className="metric-label">Threshold</span>
                <strong>&ge; {formatUSDC(liveIncomeProof[2])}</strong>
              </div>
              <div className="metric">
                <span className="metric-label">KMS Attestation</span>
                <strong style={{ color: liveIncomeProof[6] && liveIncomeProof[7] ? "#4ade80" : undefined }}>
                  {liveIncomeProof[6]
                    ? liveIncomeProof[7]
                      ? "VERIFIED TRUE (Exact Salary Hidden)"
                      : "VERIFIED FALSE"
                    : "Encrypted (Pending Reveal)"}
                </strong>
              </div>
            </div>
          </div>
        )}

        {mode === "sim" && sim.incomeProofs.length > 0 && (
          <div style={{ marginTop: "0.85rem" }}>
            <h4>No-Wallet Judge Mode Proofs</h4>
            {sim.incomeProofs.map((pf) => (
              <div key={pf.id} className="small" style={{ padding: "0.4rem 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                Proof #{pf.id} &bull; {pf.payeeLabel} &bull; Threshold &ge; {formatUSDC(pf.threshold)} &rarr;{" "}
                <strong style={{ color: pf.passed ? "#4ade80" : "#f87171" }}>
                  {pf.passed ? "PASSED (TRUE)" : "FAILED (FALSE)"}
                </strong>{" "}
                (exact salary hidden)
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
