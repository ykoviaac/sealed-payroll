import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import {
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  CUSDC_MOCK_ADDRESS,
  SOURCIFY_V2_URL,
  USDC_MOCK_ADDRESS,
  getTreasuryAddress,
} from "./config/contracts";
import {
  createInitialSimState,
  simExecutePay,
  simProveIncomeAbove,
  simRevealAggregate,
  simSetCap,
  simToggleAuditor,
  simUnshieldSalary,
  type SimState,
} from "./sim/simulator";
import { EmployerView } from "./components/EmployerView";
import { PayeeView } from "./components/PayeeView";
import { AuditorView } from "./components/AuditorView";
import { AgentOverCapDemo } from "./components/AgentOverCapDemo";
import { LiveProofPanel } from "./components/LiveProofPanel";

type Tab = "demo" | "employer" | "payee" | "auditor";

export function App() {
  const [tab, setTab] = useState<Tab>("demo");
  // Live BSC Testnet is the default experience; judges can switch to No-Wallet Judge Mode in one click.
  const [mode, setMode] = useState<"live" | "judge">("live");
  const [sim, setSim] = useState<SimState>(() => createInitialSimState());

  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const treasuryAddress = getTreasuryAddress();
  const childMode: "sim" | "live" = mode === "judge" ? "sim" : "live";

  function handleSimSetCap(payeeId: string, cap: bigint) {
    setSim((s) => simSetCap(s, payeeId, cap));
  }

  function handleSimPay(payeeId: string, amount: bigint, actor: string) {
    setSim((s) => simExecutePay(s, payeeId, amount, actor));
  }

  function handleSimBatchPay(entries: Array<{ payeeId: string; amount: bigint }>) {
    setSim((s) =>
      entries.reduce((acc, item) => simExecutePay(acc, item.payeeId, item.amount, "Employer (batchPay)"), s)
    );
  }

  function handleSimToggleAuditor(payeeId: string, grant: boolean) {
    setSim((s) => simToggleAuditor(s, payeeId, grant));
  }

  function handleSimRevealAggregate() {
    setSim((s) => simRevealAggregate(s));
  }

  function handleSimProveIncome(payeeId: string, threshold: bigint, verifierLabel: string) {
    setSim((s) => simProveIncomeAbove(s, payeeId, threshold, verifierLabel));
  }

  function handleSimUnshield(payeeId: string, amount: bigint) {
    setSim((s) => simUnshieldSalary(s, payeeId, amount));
  }

  function handleResetSim() {
    setSim(createInitialSimState());
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand-row">
            <h1>SealedPayroll</h1>
            <span className="pill">Zama FHEVM &bull; BNB Smart Chain Testnet (97)</span>
          </div>
          <p className="subtitle">
            Confidential Payroll, AI-Agent Spending Caps, Income-Threshold Proofs &amp; ERC-7984 Unshielding
          </p>
        </div>

        <div className="controls">
          <div className="mode-toggle" role="group" aria-label="Execution Mode">
            <button
              className={mode === "live" ? "active" : ""}
              onClick={() => setMode("live")}
            >
              Live BSC Testnet (Default)
            </button>
            <button
              className={mode === "judge" ? "active" : ""}
              onClick={() => setMode("judge")}
            >
              No-Wallet Judge Mode
            </button>
          </div>

          {mode === "live" && (
            <div className="wallet-controls">
              {isConnected ? (
                <>
                  {chainId !== BSC_TESTNET_CHAIN_ID && (
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => switchChain({ chainId: BSC_TESTNET_CHAIN_ID })}
                    >
                      Switch to BSC Testnet (97)
                    </button>
                  )}
                  <span className="mono small">
                    {address?.slice(0, 6)}...{address?.slice(-4)}
                  </span>
                  <button className="btn btn-secondary btn-sm" onClick={() => disconnect()}>
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const injectedConnector = connectors[0];
                    if (injectedConnector) connect({ connector: injectedConnector });
                  }}
                >
                  Connect Wallet
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <LiveProofPanel
        treasuryAddress={treasuryAddress}
        mode={mode}
        onEnterJudgeMode={() => setMode("judge")}
        onEnterLiveMode={() => setMode("live")}
      />

      {mode === "judge" && (
        <div className="sim-notice">
          <strong>No-Wallet Judge Mode Active:</strong> Inspect live BSC Testnet receipts above and walk
          through every Employer, Payee, AI-Agent Over-Cap, Income-Threshold Proof, Unshielding, and
          Selective Auditor flow interactively with zero MetaMask or tBNB required.
        </div>
      )}

      <nav className="tabs">
        <button className={tab === "demo" ? "tab active" : "tab"} onClick={() => setTab("demo")}>
          Agent Over-Cap Demo
        </button>
        <button className={tab === "employer" ? "tab active" : "tab"} onClick={() => setTab("employer")}>
          Employer View
        </button>
        <button className={tab === "payee" ? "tab active" : "tab"} onClick={() => setTab("payee")}>
          Payee, Proofs &amp; Unshield
        </button>
        <button className={tab === "auditor" ? "tab active" : "tab"} onClick={() => setTab("auditor")}>
          Auditor &amp; Verifier View
        </button>
      </nav>

      <main className="main-content">
        {tab === "demo" && (
          <AgentOverCapDemo
            mode={childMode}
            treasuryAddress={treasuryAddress}
            sim={sim}
            onSimSetCap={handleSimSetCap}
            onSimPay={handleSimPay}
            onResetSim={handleResetSim}
          />
        )}
        {tab === "employer" && (
          <EmployerView
            mode={childMode}
            treasuryAddress={treasuryAddress}
            sim={sim}
            onSimSetCap={handleSimSetCap}
            onSimPay={handleSimPay}
            onSimBatchPay={handleSimBatchPay}
            onSimToggleAuditor={handleSimToggleAuditor}
            onSimRevealAggregate={handleSimRevealAggregate}
          />
        )}
        {tab === "payee" && (
          <PayeeView
            mode={childMode}
            treasuryAddress={treasuryAddress}
            sim={sim}
            onSimPay={handleSimPay}
            onSimProveIncome={handleSimProveIncome}
            onSimUnshield={handleSimUnshield}
          />
        )}
        {tab === "auditor" && (
          <AuditorView mode={childMode} treasuryAddress={treasuryAddress} sim={sim} />
        )}
      </main>

      <footer className="footer">
        <div className="matrix-grid">
          <div>
            <h4>Encrypted On-Chain (euint64 / ebool)</h4>
            <p className="small muted">
              Per-payee caps, period spent, lifetime earnings, payout amounts, cUSDC balances, aggregate totals, income-threshold proof booleans.
            </p>
          </div>
          <div>
            <h4>Public Metadata</h4>
            <p className="small muted">
              Payee addresses, payout counts, period IDs, token address, KMS-attested boolean receipts (when explicitly revealed).
            </p>
          </div>
          <div>
            <h4>Who Can Decrypt (ACL)</h4>
            <p className="small muted">
              Employer (policy handles), Payee (own only), Auditor (granted payees only), Verifier (single income-threshold ebool only).
            </p>
          </div>
        </div>
        <div className="footer-links small muted">
          <span>
            PayrollTreasury v2:{" "}
            <a href={`${BSCSCAN_TESTNET_URL}/address/${treasuryAddress}`} target="_blank" rel="noreferrer">
              {treasuryAddress}
            </a>
          </span>
          <span>
            <a href={SOURCIFY_V2_URL} target="_blank" rel="noreferrer">
              Sourcify Verified
            </a>
          </span>
          <span>
            cUSDCMock:{" "}
            <a href={`${BSCSCAN_TESTNET_URL}/address/${CUSDC_MOCK_ADDRESS}`} target="_blank" rel="noreferrer">
              {CUSDC_MOCK_ADDRESS}
            </a>
          </span>
          <span>
            USDCMock:{" "}
            <a href={`${BSCSCAN_TESTNET_URL}/address/${USDC_MOCK_ADDRESS}`} target="_blank" rel="noreferrer">
              {USDC_MOCK_ADDRESS}
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
