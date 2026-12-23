import { useState } from "react";
import type { Address, Hex } from "viem";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { useEncrypt } from "@zama-fhe/react-sdk";
import {
  BSCSCAN_TESTNET_URL,
  CUSDC_MOCK_ADDRESS,
  PAYROLL_TREASURY_ABI,
  ZERO_ADDRESS,
  formatUSDC,
  isValidAddress,
} from "../config/contracts";
import type { SimState } from "../sim/simulator";

interface AgentOverCapDemoProps {
  mode: "sim" | "live";
  treasuryAddress: Address;
  sim: SimState;
  onSimSetCap: (payeeId: string, cap: bigint) => void;
  onSimPay: (payeeId: string, amount: bigint, actor: string) => void;
  onResetSim: () => void;
}

export function AgentOverCapDemo({
  mode,
  treasuryAddress,
  sim,
  onSimSetCap,
  onSimPay,
  onResetSim,
}: AgentOverCapDemoProps) {
  const { address } = useAccount();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();
  const encrypt = useEncrypt();

  const [step, setStep] = useState(0);
  const [liveAgentPayee, setLiveAgentPayee] = useState("");
  const [approveReqIdInput, setApproveReqIdInput] = useState("0");
  const [liveStatus, setLiveStatus] = useState("");
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);

  const agentPayee = sim.payees.find((p) => p.id === "agent-ops") ?? sim.payees[0];
  const treasuryReady = treasuryAddress !== ZERO_ADDRESS;

  const { data: liveNextRequestId, refetch: refetchNextReqId } = useReadContract({
    address: treasuryReady ? treasuryAddress : undefined,
    abi: PAYROLL_TREASURY_ABI,
    functionName: "nextRequestId",
    query: { enabled: mode === "live" && treasuryReady },
  });

  async function runStep1() {
    if (mode === "sim") {
      onSimSetCap("agent-ops", 2_000_000_000n);
      setStep(1);
      return;
    }
    const targetAddr = isValidAddress(liveAgentPayee) ? liveAgentPayee.trim() : address;
    if (!address || !treasuryReady || !targetAddr) {
      setLiveStatus("Connect wallet and configure VITE_TREASURY_ADDRESS (optional: enter agent payee 0x address).");
      return;
    }
    try {
      setLiveStatus("Encrypting $2,000 cUSDC cap via Zama FHE SDK...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: 2_000_000_000n, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "setPayeeCap",
        args: [targetAddr as Address, enc.encryptedValues[0], enc.inputProof],
      });
      setLastTxHash(hash);
      setStep(1);
      setLiveStatus(`Step 1 sent: setPayeeCap($2,000) for ${targetAddr} -> ${hash}`);
    } catch (err) {
      setLiveStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function runStep2(viaRequest: boolean) {
    if (mode === "sim") {
      onSimPay("agent-ops", 1_200_000_000n, "Autonomous Keeper Agent");
      setStep(2);
      return;
    }
    const targetAddr = isValidAddress(liveAgentPayee) ? liveAgentPayee.trim() : address;
    if (!address || !treasuryReady || !targetAddr) {
      setLiveStatus("Connect wallet and configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      setLiveStatus("Encrypting $1,200 cUSDC under-cap payout...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: 1_200_000_000n, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      const hash = viaRequest
        ? await writeContractAsync({
            address: treasuryAddress,
            abi: PAYROLL_TREASURY_ABI,
            functionName: "submitPayoutRequest",
            args: [enc.encryptedValues[0], enc.inputProof],
          })
        : await writeContractAsync({
            address: treasuryAddress,
            abi: PAYROLL_TREASURY_ABI,
            functionName: "pay",
            args: [targetAddr as Address, enc.encryptedValues[0], enc.inputProof],
          });
      setLastTxHash(hash);
      setStep(2);
      await refetchNextReqId();
      setLiveStatus(
        viaRequest
          ? `Step 2 sent: submitPayoutRequest($1,200) -> ${hash}. Approve it below via approvePayoutRequest().`
          : `Step 2 sent: direct pay($1,200) -> ${hash}`
      );
    } catch (err) {
      setLiveStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function runStep3(viaRequest: boolean) {
    if (mode === "sim") {
      onSimPay("agent-ops", 950_000_000n, "Autonomous Keeper Agent");
      setStep(3);
      return;
    }
    const targetAddr = isValidAddress(liveAgentPayee) ? liveAgentPayee.trim() : address;
    if (!address || !treasuryReady || !targetAddr) {
      setLiveStatus("Connect wallet and configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      setLiveStatus("Encrypting $950 cUSDC over-cap payout attempt...");
      const enc = await encrypt.mutateAsync({
        values: [{ value: 950_000_000n, type: "euint64" }],
        contractAddress: treasuryAddress,
        userAddress: address,
      });
      const hash = viaRequest
        ? await writeContractAsync({
            address: treasuryAddress,
            abi: PAYROLL_TREASURY_ABI,
            functionName: "submitPayoutRequest",
            args: [enc.encryptedValues[0], enc.inputProof],
          })
        : await writeContractAsync({
            address: treasuryAddress,
            abi: PAYROLL_TREASURY_ABI,
            functionName: "pay",
            args: [targetAddr as Address, enc.encryptedValues[0], enc.inputProof],
          });
      setLastTxHash(hash);
      setStep(3);
      await refetchNextReqId();
      setLiveStatus(
        viaRequest
          ? `Step 3 sent: over-cap submitPayoutRequest($950) -> ${hash}. Approve below to see silent-zero transfer.`
          : `Step 3 sent: over-cap pay($950) succeeded on-chain & silently moved $0 -> ${hash}`
      );
    } catch (err) {
      setLiveStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleApproveLiveRequest() {
    if (!treasuryReady) {
      setLiveStatus("Configure VITE_TREASURY_ADDRESS first.");
      return;
    }
    try {
      const reqId = BigInt(Math.max(0, parseInt(approveReqIdInput || "0", 10) || 0));
      setLiveStatus(`Submitting approvePayoutRequest(${reqId})...`);
      const hash = await writeContractAsync({
        address: treasuryAddress,
        abi: PAYROLL_TREASURY_ABI,
        functionName: "approvePayoutRequest",
        args: [reqId],
      });
      setLastTxHash(hash);
      setLiveStatus(`approvePayoutRequest(${reqId}) sent: ${hash}`);
    } catch (err) {
      setLiveStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function handleReset() {
    onResetSim();
    setStep(0);
    setLiveStatus("");
    setLastTxHash(null);
  }

  return (
    <div className="panel-grid">
      <section className="card card-wide">
        <div className="card-header">
          <h2>Live Agent Over-Cap Demo — Silent-Zero FHE Policy Enforcement</h2>
          <span className="badge badge-accent">
            {mode === "live" ? "Live BSC Testnet (97)" : "Interactive Local Simulation"}
          </span>
        </div>
        <p className="muted">
          Watch an autonomous AI compute agent operate under an <strong>encrypted $2,000 cap</strong>.
          When the agent attempts a payout that exceeds its remaining budget, the transaction{" "}
          <strong>succeeds without reverting</strong> and <code>FHE.select(ok, amt, 0)</code>{" "}
          silently moves <strong>$0.00 cUSDC</strong> — preventing any on-chain observer from probing
          the cap via reverts.
        </p>

        {mode === "live" && (
          <div className="inline-group">
            <label>
              Agent Payee Address (defaults to connected wallet if blank)
              <input
                type="text"
                placeholder="0x... (optional)"
                value={liveAgentPayee}
                onChange={(e) => setLiveAgentPayee(e.target.value)}
              />
            </label>
            <label style={{ maxWidth: "160px" }}>
              Request ID to Approve
              <input
                type="number"
                min="0"
                value={approveReqIdInput}
                onChange={(e) => setApproveReqIdInput(e.target.value)}
              />
            </label>
            <button
              className="btn btn-secondary"
              onClick={handleApproveLiveRequest}
              disabled={isWriting}
            >
              approvePayoutRequest()
            </button>
            {liveNextRequestId !== undefined && (
              <span className="badge">Next Req ID: {liveNextRequestId.toString()}</span>
            )}
          </div>
        )}

        <div className="demo-steps">
          <div className={`demo-step ${step >= 1 ? "done" : ""}`}>
            <span className="step-num">Step 1</span>
            <h3>Set Encrypted Cap ($2,000 cUSDC)</h3>
            <p className="small muted">
              Employer encrypts <code>2_000_000_000</code> as <code>euint64</code> and stores it on
              chain for <strong>OpsBot-01</strong>.
            </p>
            <button
              className="btn btn-primary"
              onClick={runStep1}
              disabled={encrypt.isPending || isWriting}
            >
              1. Seal $2,000 Cap
            </button>
          </div>

          <div className={`demo-step ${step >= 2 ? "done" : ""}`}>
            <span className="step-num">Step 2</span>
            <h3>Under-Cap Payout ($1,200 cUSDC)</h3>
            <p className="small muted">
              <code>FHE.le(0 + 1200, 2000) == true</code> &rarr; <code>FHE.select</code> transfers{" "}
              <strong>$1,200.00</strong>. Remaining budget: $800.
            </p>
            <div className="button-row">
              <button
                className="btn btn-primary"
                onClick={() => runStep2(false)}
                disabled={(mode === "sim" && step < 1) || encrypt.isPending || isWriting}
              >
                2. Direct pay($1,200)
              </button>
              {mode === "live" && (
                <button
                  className="btn btn-secondary"
                  onClick={() => runStep2(true)}
                  disabled={encrypt.isPending || isWriting}
                >
                  submitPayoutRequest($1,200)
                </button>
              )}
            </div>
          </div>

          <div className={`demo-step ${step >= 3 ? "done warn" : ""}`}>
            <span className="step-num">Step 3</span>
            <h3>Over-Cap Payout Attempt ($950 cUSDC)</h3>
            <p className="small muted">
              <code>FHE.le(1200 + 950, 2000) == false</code> &rarr; tx succeeds,{" "}
              <code>FHE.select</code> silently transfers <strong>$0.00</strong>!
            </p>
            <div className="button-row">
              <button
                className="btn btn-danger"
                onClick={() => runStep3(false)}
                disabled={(mode === "sim" && step < 2) || encrypt.isPending || isWriting}
              >
                3. Over-Cap pay($950)
              </button>
              {mode === "live" && (
                <button
                  className="btn btn-secondary"
                  onClick={() => runStep3(true)}
                  disabled={encrypt.isPending || isWriting}
                >
                  submitPayoutRequest($950)
                </button>
              )}
            </div>
          </div>
        </div>

        {liveStatus && (
          <div className="status-banner" style={{ marginTop: "0.75rem" }}>
            {liveStatus}
            {lastTxHash && (
              <div>
                <a
                  href={`${BSCSCAN_TESTNET_URL}/tx/${lastTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Inspect ciphertext tx on BscScan Testnet &nearr;
                </a>
              </div>
            )}
          </div>
        )}

        <div className="metric-row" style={{ marginTop: "1rem" }}>
          <div className="metric">
            <span className="metric-label">OpsBot-01 Encrypted Cap</span>
            <strong>{formatUSDC(agentPayee.cap)}</strong>
          </div>
          <div className="metric">
            <span className="metric-label">OpsBot-01 Period Spent</span>
            <strong>{formatUSDC(agentPayee.spent)}</strong>
          </div>
          <div className="metric">
            <span className="metric-label">Last Transferred (Actual)</span>
            <strong>{formatUSDC(agentPayee.lastPaid)}</strong>
          </div>
          <div className="metric">
            <span className="metric-label">On-Chain Tx Count</span>
            <strong>{agentPayee.payoutCount} (0 Reverts)</strong>
          </div>
        </div>

        <div className="button-row" style={{ marginTop: "1rem" }}>
          <button className="btn btn-secondary" onClick={handleReset}>
            Reset Demo State
          </button>
          <a
            className="btn btn-secondary"
            href={`${BSCSCAN_TESTNET_URL}/address/${CUSDC_MOCK_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
          >
            Inspect cUSDCMock on BscScan Testnet &nearr;
          </a>
        </div>
      </section>

      <section className="card card-wide">
        <div className="card-header">
          <h2>Public BscScan View vs Private Decrypted Outcome</h2>
          <span className="badge">Live Audit Log</span>
        </div>
        <div className="log-list">
          {sim.logs.slice(0, 8).map((log) => (
            <div key={log.id} className={`log-entry ${log.silentZero ? "log-silent-zero" : ""}`}>
              <div className="log-top">
                <strong>{log.actor}</strong>
                <code className="mono">{log.action}</code>
                <span className="muted small">{log.timestamp}</span>
              </div>
              <div className="log-split">
                <div>
                  <span className="tag">Public Chain (BscScan)</span>
                  <p className="small">{log.publicView}</p>
                </div>
                <div>
                  <span className="tag tag-private">Authorized Decrypted View</span>
                  <p className="small">{log.privateOutcome}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
