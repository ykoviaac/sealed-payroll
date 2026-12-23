import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import {
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  CUSDC_MOCK_ADDRESS,
  getTreasuryAddress,
} from "./config/contracts";
import {
  createInitialSimState,
  simExecutePay,
  simRevealAggregate,
  simSetCap,
  simToggleAuditor,
  type SimState,
} from "./sim/simulator";
import { EmployerView } from "./components/EmployerView";
import { PayeeView } from "./components/PayeeView";
import { AuditorView } from "./components/AuditorView";
import { AgentOverCapDemo } from "./components/AgentOverCapDemo";

type Tab = "demo" | "employer" | "payee" | "auditor";

export function App() {
  const [tab, setTab] = useState<Tab>("demo");
  const [mode, setMode] = useState<"sim" | "live">("sim");
  const [sim, setSim] = useState<SimState>(() => createInitialSimState());

  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const treasuryAddress = getTreasuryAddress();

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
            Confidential Payroll &amp; AI-Agent Payout Treasury with Encrypted Spending Policies (ERC-7984)
          </p>
        </div>

        <div className="controls">
          <div className="mode-toggle" role="group" aria-label="Execution Mode">
            <button
              className={mode === "sim" ? "active" : ""}
              onClick={() => setMode("sim")}
            >
              Interactive Local Simulation
            </button>
            <button
              className={mode === "live" ? "active" : ""}
              onClick={() => setMode("live")}
            >
              Live BSC Testnet Wallet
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

      {mode === "sim" && (
        <div className="sim-notice">
          <strong>Interactive Local Simulation Mode:</strong> Mirrors exact on-chain{" "}
          <code>PayrollTreasury.sol</code> FHEVM ciphertext handles, ACL isolation, and silent-zero{" "}
          <code>FHE.select</code> behavior with zero tBNB required. Switch to{" "}
          <strong>Live BSC Testnet Wallet</strong> above to interact with BSC Testnet (chainId 97).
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
          Payee View
        </button>
        <button className={tab === "auditor" ? "tab active" : "tab"} onClick={() => setTab("auditor")}>
          Auditor View
        </button>
      </nav>

      <main className="main-content">
        {tab === "demo" && (
          <AgentOverCapDemo
            mode={mode}
            treasuryAddress={treasuryAddress}
            sim={sim}
            onSimSetCap={handleSimSetCap}
            onSimPay={handleSimPay}
            onResetSim={handleResetSim}
          />
        )}
        {tab === "employer" && (
          <EmployerView
            mode={mode}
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
            mode={mode}
            treasuryAddress={treasuryAddress}
            sim={sim}
            onSimPay={handleSimPay}
          />
        )}
        {tab === "auditor" && (
          <AuditorView mode={mode} treasuryAddress={treasuryAddress} sim={sim} />
        )}
      </main>

      <footer className="footer">
        <div className="matrix-grid">
          <div>
            <h4>Encrypted On-Chain (euint64)</h4>
            <p className="small muted">
              Per-payee caps, period spent, payout amounts, cUSDC balances, aggregate totals.
            </p>
          </div>
          <div>
            <h4>Public Metadata</h4>
            <p className="small muted">
              Payee addresses, payout timestamps/counts, period IDs, token address, gas.
            </p>
          </div>
          <div>
            <h4>Who Can Decrypt (ACL)</h4>
            <p className="small muted">
              Employer (all handles), Payee (own only), Auditor (granted payees only), Public (aggregate only if KMS-revealed).
            </p>
          </div>
        </div>
        <div className="footer-links small muted">
          <span>
            cUSDCMock:{" "}
            <a
              href={`${BSCSCAN_TESTNET_URL}/address/${CUSDC_MOCK_ADDRESS}`}
              target="_blank"
              rel="noreferrer"
            >
              {CUSDC_MOCK_ADDRESS}
            </a>
          </span>
          <span>Chain: BNB Smart Chain Testnet (97)</span>
        </div>
      </footer>
    </div>
  );
}
