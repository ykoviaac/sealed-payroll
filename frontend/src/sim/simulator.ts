import { keccak256, toHex } from "viem";
import type { Hex } from "viem";

export interface SimPayee {
  id: string;
  label: string;
  role: "Human Contractor" | "AI Agent Wallet";
  address: `0x${string}`;
  cap: bigint;
  spent: bigint;
  lastPaid: bigint;
  balance: bigint;
  unshieldedUsdc: bigint;
  capHandle: Hex;
  spentHandle: Hex;
  lastPaidHandle: Hex;
  payoutCount: number;
  auditorGranted: boolean;
  active: boolean;
}

export interface SimTxLog {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  payeeLabel?: string;
  encryptedHandle: Hex;
  publicView: string;
  privateOutcome: string;
  silentZero?: boolean;
}

export interface SimIncomeProof {
  id: number;
  payeeId: string;
  payeeLabel: string;
  verifierLabel: string;
  threshold: bigint;
  passed: boolean;
  resultHandle: Hex;
  kmsAttested: boolean;
  createdAt: string;
}

export interface SimState {
  periodId: number;
  employerBalance: bigint;
  operatorApproved: boolean;
  agentAuthorized: boolean;
  periodTotal: bigint;
  periodTotalHandle: Hex;
  revealRequested: boolean;
  revealedTotal: bigint | null;
  payees: SimPayee[];
  incomeProofs: SimIncomeProof[];
  logs: SimTxLog[];
}

let nonceCounter = 1;

function nextHandle(tag: string, value: bigint): Hex {
  nonceCounter += 1;
  return keccak256(toHex(`sealed-payroll:${tag}:${value.toString()}:${nonceCounter}`));
}

export function createInitialSimState(): SimState {
  const payees: SimPayee[] = [
    {
      id: "alice",
      label: "Alice (Lead Engineer)",
      role: "Human Contractor",
      address: "0x1111111111111111111111111111111111111111",
      cap: 5_000_000_000n, // $5,000
      spent: 2_000_000_000n, // $2,000
      lastPaid: 2_000_000_000n,
      balance: 2_000_000_000n,
      unshieldedUsdc: 0n,
      capHandle: nextHandle("cap:alice", 5_000_000_000n),
      spentHandle: nextHandle("spent:alice", 2_000_000_000n),
      lastPaidHandle: nextHandle("last:alice", 2_000_000_000n),
      payoutCount: 1,
      auditorGranted: true,
      active: true,
    },
    {
      id: "agent-ops",
      label: "OpsBot-01 (AI Compute Agent)",
      role: "AI Agent Wallet",
      address: "0x2222222222222222222222222222222222222222",
      cap: 2_000_000_000n, // $2,000
      spent: 0n,
      lastPaid: 0n,
      balance: 0n,
      unshieldedUsdc: 0n,
      capHandle: nextHandle("cap:agent", 2_000_000_000n),
      spentHandle: nextHandle("spent:agent", 0n),
      lastPaidHandle: nextHandle("last:agent", 0n),
      payoutCount: 0,
      auditorGranted: false,
      active: true,
    },
    {
      id: "bob",
      label: "Bob (Security Researcher)",
      role: "Human Contractor",
      address: "0x3333333333333333333333333333333333333333",
      cap: 3_500_000_000n, // $3,500
      spent: 1_500_000_000n, // $1,500
      lastPaid: 1_500_000_000n,
      balance: 1_500_000_000n,
      unshieldedUsdc: 0n,
      capHandle: nextHandle("cap:bob", 3_500_000_000n),
      spentHandle: nextHandle("spent:bob", 1_500_000_000n),
      lastPaidHandle: nextHandle("last:bob", 1_500_000_000n),
      payoutCount: 1,
      auditorGranted: false,
      active: true,
    },
  ];

  const periodTotal = 3_500_000_000n;
  return {
    periodId: 1,
    employerBalance: 96_500_000_000n, // $96,500 remaining
    operatorApproved: true,
    agentAuthorized: true,
    periodTotal,
    periodTotalHandle: nextHandle("total:1", periodTotal),
    revealRequested: false,
    revealedTotal: null,
    payees,
    incomeProofs: [
      {
        id: 0,
        payeeId: "alice",
        payeeLabel: "Alice (Lead Engineer)",
        verifierLabel: "Landlord / Lender Auditor",
        threshold: 1_500_000_000n,
        passed: true,
        resultHandle: nextHandle("income-proof:0", 1n),
        kmsAttested: true,
        createdAt: "Init (Pre-verified)",
      },
    ],
    logs: [
      {
        id: 1,
        timestamp: "Init",
        actor: "Employer",
        action: "setOperator(PayrollTreasury, max)",
        encryptedHandle: nextHandle("init", 0n),
        publicView: "Operator approved for ERC-7984 cUSDCMock",
        privateOutcome: "Treasury can execute confidentialTransferFrom(employer -> payee)",
      },
    ],
  };
}

export function simExecutePay(
  state: SimState,
  payeeId: string,
  amount: bigint,
  actor: string
): SimState {
  const idx = state.payees.findIndex((p) => p.id === payeeId);
  if (idx === -1) return state;

  const target = state.payees[idx];
  const candidateSpent = target.spent + amount;
  const withinCap = candidateSpent <= target.cap;
  const funded = state.employerBalance >= amount;
  const actual = withinCap && funded ? amount : 0n;
  const silentZero = amount > 0n && actual === 0n;

  const newSpent = target.spent + actual;
  const newSpentHandle = nextHandle(`spent:${target.id}`, newSpent);
  const newLastHandle = nextHandle(`last:${target.id}`, actual);
  const newTotal = state.periodTotal + actual;
  const newTotalHandle = nextHandle(`total:${state.periodId}`, newTotal);

  const updatedPayee: SimPayee = {
    ...target,
    spent: newSpent,
    lastPaid: actual,
    balance: target.balance + actual,
    spentHandle: newSpentHandle,
    lastPaidHandle: newLastHandle,
    payoutCount: target.payoutCount + 1,
  };

  const payees = [...state.payees];
  payees[idx] = updatedPayee;

  const log: SimTxLog = {
    id: state.logs.length + 1,
    timestamp: new Date().toLocaleTimeString(),
    actor,
    action: "pay(payee, encAmount, inputProof)",
    payeeLabel: target.label,
    encryptedHandle: newLastHandle,
    publicView: `Tx succeeded (status 0x1). On-chain transfer handle: ${newLastHandle.slice(0, 14)}...`,
    privateOutcome: silentZero
      ? `OVER-CAP: FHE.select(ok, amt, 0) silently transferred $0.00 — cap never leaked!`
      : `UNDER-CAP: Transferred $${(Number(actual) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })} cUSDC`,
    silentZero,
  };

  return {
    ...state,
    employerBalance: state.employerBalance - actual,
    periodTotal: newTotal,
    periodTotalHandle: newTotalHandle,
    payees,
    logs: [log, ...state.logs],
  };
}

export function simSetCap(state: SimState, payeeId: string, newCap: bigint): SimState {
  const payees = state.payees.map((p) =>
    p.id === payeeId
      ? { ...p, cap: newCap, capHandle: nextHandle(`cap:${p.id}`, newCap) }
      : p
  );
  const target = payees.find((p) => p.id === payeeId);
  if (!target) return state;

  return {
    ...state,
    payees,
    logs: [
      {
        id: state.logs.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        actor: "Employer",
        action: "setPayeeCap(payee, encCap, inputProof)",
        payeeLabel: target.label,
        encryptedHandle: target.capHandle,
        publicView: `Encrypted cap updated -> handle ${target.capHandle.slice(0, 14)}...`,
        privateOutcome: `New cap $${(Number(newCap) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })} (visible only to Employer, Payee, & granted Auditor)`,
      },
      ...state.logs,
    ],
  };
}

export function simToggleAuditor(state: SimState, payeeId: string, grant: boolean): SimState {
  const payees = state.payees.map((p) =>
    p.id === payeeId ? { ...p, auditorGranted: grant } : p
  );
  const target = payees.find((p) => p.id === payeeId);
  if (!target) return state;

  return {
    ...state,
    payees,
    logs: [
      {
        id: state.logs.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        actor: "Employer",
        action: grant
          ? "grantAuditorAccess(payee, auditor)"
          : "revokeAuditorAccess(payee, auditor)",
        payeeLabel: target.label,
        encryptedHandle: target.spentHandle,
        publicView: grant
          ? `FHE.allow granted on ${target.label} handles only`
          : `Future handle grants revoked for ${target.label}`,
        privateOutcome: grant
          ? "Auditor can decrypt this payee's cap/spent/lastPaid; all other payees remain opaque"
          : "Auditor blocked from decrypting future payouts (historical handles remain permanent per FHEVM ACL)",
      },
      ...state.logs,
    ],
  };
}

export function simRevealAggregate(state: SimState): SimState {
  return {
    ...state,
    revealRequested: true,
    revealedTotal: state.periodTotal,
    logs: [
      {
        id: state.logs.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        actor: "Employer + KMS",
        action: "requestAggregateReveal -> FHE.checkSignatures -> finalizeAggregateReveal",
        encryptedHandle: state.periodTotalHandle,
        publicView: `KMS-verified aggregate period total finalized on-chain: $${(Number(state.periodTotal) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        privateOutcome: "Individual salaries & caps remain 100% encrypted",
      },
      ...state.logs,
    ],
  };
}


export function simProveIncomeAbove(
  state: SimState,
  payeeId: string,
  threshold: bigint,
  verifierLabel: string
): SimState {
  const target = state.payees.find((p) => p.id === payeeId);
  if (!target) return state;

  const passed = target.spent >= threshold;
  const resultHandle = nextHandle(`income-proof:${target.id}`, passed ? 1n : 0n);
  const newProof: SimIncomeProof = {
    id: state.incomeProofs.length,
    payeeId: target.id,
    payeeLabel: target.label,
    verifierLabel: verifierLabel || "Landlord / Lender",
    threshold,
    passed,
    resultHandle,
    kmsAttested: true,
    createdAt: new Date().toLocaleTimeString(),
  };

  return {
    ...state,
    incomeProofs: [newProof, ...state.incomeProofs],
    logs: [
      {
        id: state.logs.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        actor: target.label,
        action: "proveIncomeAbove(threshold, verifier)",
        payeeLabel: target.label,
        encryptedHandle: resultHandle,
        publicView: `FHE.ge(lifetimeEarned, $${(Number(threshold) / 1e6).toLocaleString("en-US")}) -> ebool ${resultHandle.slice(0, 14)}...`,
        privateOutcome: `KMS-attested boolean: ${passed ? "PASSED (TRUE)" : "BELOW THRESHOLD (FALSE)"} — exact salary never disclosed!`,
      },
      ...state.logs,
    ],
  };
}

export function simUnshieldSalary(
  state: SimState,
  payeeId: string,
  amount: bigint
): SimState {
  const idx = state.payees.findIndex((p) => p.id === payeeId);
  if (idx === -1) return state;
  const target = state.payees[idx];
  const actual = amount > 0n && amount <= target.balance ? amount : 0n;
  const unwrapHandle = nextHandle(`unwrap:${target.id}`, actual);

  const updatedPayee: SimPayee = {
    ...target,
    balance: target.balance - actual,
    unshieldedUsdc: target.unshieldedUsdc + actual,
  };
  const payees = [...state.payees];
  payees[idx] = updatedPayee;

  return {
    ...state,
    payees,
    logs: [
      {
        id: state.logs.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        actor: target.label,
        action: "unshieldSalary(encAmount, proof, recipient) -> finalizeUnshield",
        payeeLabel: target.label,
        encryptedHandle: unwrapHandle,
        publicView: `ERC-7984 unwrap request ${unwrapHandle.slice(0, 14)}... finalized via Zama KMS`,
        privateOutcome:
          actual > 0n
            ? `Unshielded $${(Number(actual) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })} cUSDC -> plain USDCMock`
            : "Unshield amount exceeded shielded cUSDC balance ($0.00 released)",
      },
      ...state.logs,
    ],
  };
}
