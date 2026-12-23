import { useState } from "react";
import type { Address, Hex } from "viem";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { useEncrypt, useDecryptPublicValues } from "@zama-fhe/react-sdk";
import {
  BSCSCAN_TESTNET_URL,
  CUSDC_MOCK_ADDRESS,
  ERC7984_ABI,
  PAYROLL_TREASURY_ABI,
  ZERO_ADDRESS,
  formatUSDC,
  isValidAddress,
  parseUSDC,
} from "../config/contracts";
import type { SimState } from "../sim/simulator";

interface EmployerViewProps {
  mode: "sim" | "live";
  treasuryAddress: Address;
  sim: SimState;
  onSimSetCap: (payeeId: string, cap: bigint) => void;
  onSimPay: (payeeId: string, amount: bigint, actor: string) => void;
  onSimBatchPay: (entries: Array<{ payeeId: string; amount: bigint }>) => void;
  onSimToggleAuditor: (payeeId: string, grant: boolean) => void;
  onSimRevealAggregate: () => void;
}

export function EmployerView({
  mode,
  treasuryAddress,
  sim,
  onSimSetCap,
  onSimPay,
  onSimBatchPay,
  onSimToggleAuditor,
  onSimRevealAggregate,
}: EmployerViewProps) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();
  const encrypt = useEncrypt();
  const decryptPublic = useDecryptPublicValues();

  const [selectedPayeeId, setSelectedPayeeId] = useState(sim.payees[0]?.id ?? "alice");
  const [livePayeeAddr, setLivePayeeAddr] = useState("");
  const [capInput, setCapInput] = useState("5000");
  const [payInput, setPayInput] = useState("1250");
  const [agentAddr, setAgentAddr] = useState("");
  const [auditorPayeeAddr, setAuditorPayeeAddr] = useState("");
  const [auditorAddr, setAuditorAddr] = useState("");
  const [batchLines, setBatchLines] = useState(
    "0x1111111111111111111111111111111111111111,1000\n0x2222222222222222222222222222222222222222,500"
  );
  const [revealPeriodInput, setRevealPeriodInput] = useState("1");
  const [status, setStatus] = useState<string>("");
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);

  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;
  const periodIdBigInt = BigInt(Math.max(1, parseInt(revealPeriodInput || "1", 10) || 1));

  const { data: livePeriodId } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "currentPeriodId",
    query: { enabled: mode === "live" && treasuryReady },
  });

  const { data: liveRevealed } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "isPeriodTotalRevealed",
    args: [periodIdBigInt],
    query: { enabled: mode === "live" && treasuryReady },
  });

  const { data: liveRevealedTotal } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "revealedPeriodTotals",
    args: [periodIdBigInt],
    query: { enabled: mode === "live" && treasuryReady && Boolean(liveRevealed) },
  });

  async function handleApproveOperator() {
    if (mode === "sim") {
      setStatus("Simulation: cUSDCMock operator already approved for PayrollTreasury.");
      return;
    }
    if (!treasuryReady) {
      setStatus("Set VITE_TREASURY_ADDRESS after deploying PayrollTreasury to BSC Testnet.");
      return;
    }
    try {
      setStatus("Sending cUSDCMock.setOperator(treasury, maxUint48)...");
      const hash = await writeContractAsync({
        address: CUSDC_MOCK_ADDRESS,
        abi: ERC7984_ABI,
        functionName: "setOperator",
        args: [treasuryAddress, 281474976710655],
      });
      setLastTxHash(hash);
      setStatus(`Operator approval submitted: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleSetCap() {
    const amount = parseUSDC(capInput);
    if (mode === "sim") {
      onSimSetCap(selectedPayeeId, amount);
      setStatus(`Updated encrypted cap to ${formatUSDC(amount)} (local simulation).`);
      return;
    }
    if (!address || !treasuryReady || !isValidAddress(livePayeeAddr)) {
      setStatus("Connect wallet, configure VITE_TREASURY_ADDRESS, and enter a valid 0x payee address.");
      return;
    }
    try {
      setStatus("Encrypting cap via Zama FHE SDK (Web Worker)...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: amount, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      setStatus("Submitting setPayeeCap transaction...");
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "setPayeeCap",
        args: [livePayeeAddr.trim() as Address, enc.encryptedValues[0], enc.inputProof],
      });
      setLastTxHash(hash);
      setStatus(`Encrypted cap tx sent: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handlePay() {
    const amount = parseUSDC(payInput);
    if (mode === "sim") {
      onSimPay(selectedPayeeId, amount, "Employer");
      setStatus(`Executed confidential pay() for ${formatUSDC(amount)} (local simulation).`);
      return;
    }
    if (!address || !treasuryReady || !isValidAddress(livePayeeAddr)) {
      setStatus("Connect wallet, configure VITE_TREASURY_ADDRESS, and enter a valid 0x payee address.");
      return;
    }
    try {
      setStatus("Encrypting payout amount via Zama FHE SDK...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: amount, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "pay",
        args: [livePayeeAddr.trim() as Address, enc.encryptedValues[0], enc.inputProof],
      });
      setLastTxHash(hash);
      setStatus(`Confidential pay() tx sent: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleLiveBatchPay() {
    if (mode === "sim") {
      onSimBatchPay([
        { payeeId: "alice", amount: 1_000_000_000n },
        { payeeId: "agent-ops", amount: 500_000_000n },
        { payeeId: "bob", amount: 2_500_000_000n },
      ]);
      setStatus(
        "Executed mixed batchPay(): Alice +$1,000, OpsBot-01 +$500, Bob over-cap -> silently $0.00."
      );
      return;
    }
    if (!address || !treasuryReady) {
      setStatus("Connect wallet and configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    const parsedRows = batchLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [addrPart = "", amtPart = ""] = line.split(",");
        return { addr: addrPart.trim(), amount: parseUSDC(amtPart.trim()) };
      });

    if (parsedRows.length === 0 || parsedRows.length > 10) {
      setStatus("Provide between 1 and 10 rows formatted as: 0xPayeeAddress,amount");
      return;
    }
    if (parsedRows.some((r) => !isValidAddress(r.addr))) {
      setStatus("One or more batch payee addresses are invalid 0x EVM addresses.");
      return;
    }

    try {
      setStatus(`Encrypting ${parsedRows.length} payout amounts into one shared Zama input proof...`);
      const enc = await encrypt.mutateAsync({
        values: parsedRows.map((r) => ({ value: r.amount, type: "euint64" as const })),
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      setStatus("Submitting batchPay() transaction to BSC Testnet...");
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "batchPay",
        args: [
          parsedRows.map((r) => r.addr as Address),
          [...enc.encryptedValues],
          enc.inputProof,
        ],
      });
      setLastTxHash(hash);
      setStatus(`Confidential batchPay(${parsedRows.length}) tx sent: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleSetAgent(authorized: boolean) {
    if (mode === "sim") {
      setStatus(`Simulation: Agent authorization set to ${authorized ? "ENABLED" : "REVOKED"}.`);
      return;
    }
    if (!treasuryReady || !isValidAddress(agentAddr)) {
      setStatus("Configure VITE_TREASURY_ADDRESS and enter a valid 0x agent address.");
      return;
    }
    try {
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "setAgent",
        args: [agentAddr.trim() as Address, authorized],
      });
      setLastTxHash(hash);
      setStatus(`setAgent(${authorized}) tx sent: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleLiveAuditorAccess(grant: boolean) {
    if (mode === "sim") {
      onSimToggleAuditor(selectedPayeeId, grant);
      setStatus(
        grant
          ? "Simulation: FHE.allow granted on selected payee."
          : "Simulation: Revoked future handle grants on selected payee."
      );
      return;
    }
    if (!treasuryReady || !isValidAddress(auditorPayeeAddr) || !isValidAddress(auditorAddr)) {
      setStatus("Configure VITE_TREASURY_ADDRESS and enter valid 0x payee & auditor addresses.");
      return;
    }
    try {
      const fn = grant ? "grantAuditorAccess" : "revokeAuditorAccess";
      setStatus(`Submitting ${fn}() transaction...`);
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: fn,
        args: [auditorPayeeAddr.trim() as Address, auditorAddr.trim() as Address],
      });
      setLastTxHash(hash);
      setStatus(`${fn}() tx sent: ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleRequestAggregateReveal() {
    if (mode === "sim") {
      onSimRevealAggregate();
      setStatus("Simulation: KMS public decryption proof verified on-chain (FHE.checkSignatures).");
      return;
    }
    if (!treasuryReady) {
      setStatus("Deploy PayrollTreasury and set VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      setStatus(`Submitting requestAggregateReveal(period ${periodIdBigInt})...`);
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "requestAggregateReveal",
        args: [periodIdBigInt],
      });
      setLastTxHash(hash);
      setStatus(
        `requestAggregateReveal tx sent (${hash}). Once confirmed, click "Fetch KMS Proof & Finalize".`
      );
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleFinalizeAggregateReveal() {
    if (mode === "sim") {
      onSimRevealAggregate();
      setStatus("Simulation: Aggregate period total finalized on-chain.");
      return;
    }
    if (!treasuryReady || !publicClient) {
      setStatus("Connect wallet to BSC Testnet and configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      setStatus(`Reading period #${periodIdBigInt} encrypted total handle from chain...`);
      const totalHandle = await publicClient.readContract({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "getPeriodTotalHandle",
        args: [periodIdBigInt],
      });

      setStatus("Requesting KMS public decryption & cryptographic proof via Zama Relayer...");
      const pubResult = await decryptPublic.mutateAsync([totalHandle]);
      const clearValue = pubResult.clearValues[totalHandle];
      if (typeof clearValue !== "bigint") {
        throw new Error("KMS public decryption did not return a bigint cleartext total.");
      }

      setStatus(
        `Submitting finalizeAggregateReveal(period ${periodIdBigInt}, ${formatUSDC(clearValue)}, proof)...`
      );
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "finalizeAggregateReveal",
        args: [periodIdBigInt, clearValue, pubResult.decryptionProof],
      });
      setLastTxHash(hash);
      setStatus(`Aggregate total verified & finalized on-chain (${formatUSDC(clearValue)}): ${hash}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <div className="panel-grid">
      <section className="card">
        <div className="card-header">
          <h2>1. Treasury Funding &amp; ERC-7984 Operator</h2>
          <span className="badge badge-accent">cUSDCMock (BSC 97)</span>
        </div>
        <p className="muted">
          Employer wraps <code>USDCMock</code> into confidential <code>cUSDCMock</code> and grants{" "}
          <code>PayrollTreasury</code> operator permission so payouts execute via{" "}
          <code>confidentialTransferFrom</code>.
        </p>
        <div className="metric-row">
          <div className="metric">
            <span className="metric-label">Treasury Balance (Employer View)</span>
            <strong>
              {mode === "sim" ? `${formatUSDC(sim.employerBalance)} cUSDC` : "Encrypted (ERC-7984)"}
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">
              Period #{mode === "live" && livePeriodId ? livePeriodId.toString() : sim.periodId} Total
            </span>
            <strong>
              {mode === "live"
                ? liveRevealed && liveRevealedTotal !== undefined
                  ? `${formatUSDC(liveRevealedTotal)} (Revealed)`
                  : "Encrypted (euint64)"
                : sim.revealedTotal !== null
                  ? `${formatUSDC(sim.revealedTotal)} (Revealed)`
                  : "Encrypted (euint64)"}
            </strong>
          </div>
        </div>
        <button className="btn btn-secondary" onClick={handleApproveOperator} disabled={isWriting}>
          Approve PayrollTreasury as cUSDC Operator
        </button>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>2. Encrypted Per-Payee Cap &amp; Single Pay</h2>
          <span className="badge badge-lock">FHE.le + FHE.select</span>
        </div>
        <div className="form-grid">
          {mode === "sim" ? (
            <label>
              Target Payee
              <select value={selectedPayeeId} onChange={(e) => setSelectedPayeeId(e.target.value)}>
                {sim.payees.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.role})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Payee EVM Address (0x...)
              <input
                type="text"
                placeholder="0x..."
                value={livePayeeAddr}
                onChange={(e) => setLivePayeeAddr(e.target.value)}
              />
            </label>
          )}

          <div className="inline-group">
            <label>
              Per-Period Cap (cUSDC)
              <input
                type="number"
                min="0"
                step="100"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
              />
            </label>
            <button
              className="btn btn-primary"
              onClick={handleSetCap}
              disabled={encrypt.isPending || isWriting}
            >
              Encrypt &amp; Set Cap
            </button>
          </div>

          <div className="inline-group">
            <label>
              Payout Amount (cUSDC)
              <input
                type="number"
                min="0"
                step="50"
                value={payInput}
                onChange={(e) => setPayInput(e.target.value)}
              />
            </label>
            <button
              className="btn btn-primary"
              onClick={handlePay}
              disabled={encrypt.isPending || isWriting}
            >
              Execute Confidential pay()
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>3. Batch Pay (Up to 10 Payees, 1 Proof)</h2>
          <span className="badge badge-lock">batchPay()</span>
        </div>
        <div className="form-grid">
          {mode === "live" && (
            <label>
              Payee Rows (<code>0xAddress,amount</code> per line, max 10)
              <textarea
                rows={4}
                value={batchLines}
                onChange={(e) => setBatchLines(e.target.value)}
                className="mono"
              />
            </label>
          )}
          <button
            className="btn btn-primary"
            onClick={handleLiveBatchPay}
            disabled={encrypt.isPending || isWriting}
          >
            {mode === "sim"
              ? "Run Mixed batchPay() (2 Under-Cap + 1 Over-Cap)"
              : "Encrypt & Submit Live batchPay()"}
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>4. Agent Auth, Auditor ACL &amp; Aggregate Reveal</h2>
          <span className="badge">KMS Verified</span>
        </div>
        <div className="form-grid">
          <div className="inline-group">
            <label>
              Autonomous Payroll Agent (0x...)
              <input
                type="text"
                placeholder="0x..."
                value={agentAddr}
                onChange={(e) => setAgentAddr(e.target.value)}
              />
            </label>
            <button className="btn btn-secondary" onClick={() => handleSetAgent(true)}>
              Authorize
            </button>
            <button className="btn btn-danger" onClick={() => handleSetAgent(false)}>
              Revoke
            </button>
          </div>

          {mode === "live" && (
            <div className="inline-group">
              <label>
                Payee (for Auditor ACL)
                <input
                  type="text"
                  placeholder="0xPayee..."
                  value={auditorPayeeAddr}
                  onChange={(e) => setAuditorPayeeAddr(e.target.value)}
                />
              </label>
              <label>
                Auditor Address
                <input
                  type="text"
                  placeholder="0xAuditor..."
                  value={auditorAddr}
                  onChange={(e) => setAuditorAddr(e.target.value)}
                />
              </label>
              <button
                className="btn btn-secondary"
                onClick={() => handleLiveAuditorAccess(true)}
                disabled={isWriting}
              >
                Grant FHE.allow
              </button>
              <button
                className="btn btn-danger"
                onClick={() => handleLiveAuditorAccess(false)}
                disabled={isWriting}
              >
                Revoke
              </button>
            </div>
          )}

          <div className="inline-group">
            {mode === "live" && (
              <label style={{ maxWidth: "110px" }}>
                Period ID
                <input
                  type="number"
                  min="1"
                  value={revealPeriodInput}
                  onChange={(e) => setRevealPeriodInput(e.target.value)}
                />
              </label>
            )}
            <button
              className="btn btn-secondary"
              onClick={handleRequestAggregateReveal}
              disabled={isWriting}
            >
              1. Request Aggregate Reveal
            </button>
            {mode === "live" && (
              <button
                className="btn btn-primary"
                onClick={handleFinalizeAggregateReveal}
                disabled={decryptPublic.isPending || isWriting}
              >
                2. Fetch KMS Proof &amp; Finalize
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="card card-wide">
        <div className="card-header">
          <h2>Registered Payees &amp; Auditor Disclosure Controls</h2>
          <span className="badge">{mode === "sim" ? "Simulation ACL View" : "Reference Preview"}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Payee</th>
                <th>Role</th>
                <th>Encrypted Cap</th>
                <th>Period Spent</th>
                <th>Last Paid</th>
                <th>Payouts</th>
                <th>Auditor ACL</th>
              </tr>
            </thead>
            <tbody>
              {sim.payees.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.label}</strong>
                    <div className="mono small">{p.address}</div>
                  </td>
                  <td>{p.role}</td>
                  <td>
                    {formatUSDC(p.cap)}
                    <div className="mono small">{p.capHandle.slice(0, 12)}...</div>
                  </td>
                  <td>
                    {formatUSDC(p.spent)}
                    <div className="mono small">{p.spentHandle.slice(0, 12)}...</div>
                  </td>
                  <td>{formatUSDC(p.lastPaid)}</td>
                  <td>{p.payoutCount}</td>
                  <td>
                    <button
                      className={p.auditorGranted ? "btn btn-sm btn-danger" : "btn btn-sm btn-secondary"}
                      onClick={() => onSimToggleAuditor(p.id, !p.auditorGranted)}
                    >
                      {p.auditorGranted ? "Revoke Auditor" : "Grant FHE.allow"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {status && (
          <div className="status-banner">
            {status}
            {lastTxHash && (
              <div>
                <a
                  href={`${BSCSCAN_TESTNET_URL}/tx/${lastTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View transaction on BscScan Testnet &nearr;
                </a>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
