# SealedPayroll

**Confidential Payroll & AI-Agent Payout Treasury with Encrypted Spending Policies**
Built for the **BNB Privacy Hackathon — Zama Confidential Onchain Finance Track** on **BNB Smart Chain Testnet (chainId `97`)**.

**Source code:** [github.com/ykoviaac/sealed-payroll](https://github.com/ykoviaac/sealed-payroll)

## Live Demo & Submission Links

| Item | Link |
| --- | --- |
| **Live Web App** | [https://sealed-payroll.netlify.app](https://sealed-payroll.netlify.app) |
| **Demo Walkthrough Video (Player)** | [https://sealed-payroll.netlify.app/demo.html](https://sealed-payroll.netlify.app/demo.html) |
| **Direct Video MP4** | [https://sealed-payroll.netlify.app/demo.mp4](https://sealed-payroll.netlify.app/demo.mp4) |
| **HackQuest Project Page** | [https://www.hackquest.io/projects/SealedPayroll-CgZuEx](https://www.hackquest.io/projects/SealedPayroll-CgZuEx) |
| **BSC Testnet `PayrollTreasury`** | [`0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a`](https://testnet.bscscan.com/address/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a) |
| **Sourcify Exact Match** | [https://repo.sourcify.dev/97/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a](https://repo.sourcify.dev/97/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a) |

---

## Live Deployment & Verification

- **Live App:** [https://sealed-payroll.netlify.app](https://sealed-payroll.netlify.app)
- **Contract (`PayrollTreasury`, BSC Testnet `chainId 97`):** [`0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a`](https://testnet.bscscan.com/address/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a)
- **Deploy Tx:** [`0xa2adb7d119d125396251302c8b7d52a7009ce37e6f896608a5e0c26e8e24f22d`](https://testnet.bscscan.com/tx/0xa2adb7d119d125396251302c8b7d52a7009ce37e6f896608a5e0c26e8e24f22d) (Block `#150356595`, `2,907,725` gas)
- **Source Verification:** [Sourcify Exact Match (chain 97)](https://repo.sourcify.dev/97/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a) (`creationMatch` + `runtimeMatch`, match ID `63540324`)
- **Confidential Token (`cUSDCMock`):** `0xbD875FBC6048461f703691793049Da082CeF9e78`

The frontend defaults to this live `PayrollTreasury` address when `VITE_TREASURY_ADDRESS` is unset or invalid.

---

## Why SealedPayroll?

On transparent blockchains, paying contractors or funding autonomous AI agents exposes every salary, vendor rate, and agent spending budget to competitors, coworkers, and attackers. Worse, naive privacy wrappers still leak caps if over-budget transactions revert.

**SealedPayroll** puts **Zama FHEVM** to work as a **homomorphic policy engine**:
- Per-payee spending caps (`cap`), period-to-date spend (`spent`), last payout (`lastPaid`), and transfer amounts stay **encrypted (`euint64`) on-chain**.
- `pay()`, `batchPay()`, and `approvePayoutRequest()` evaluate `FHE.le(spent + amount, cap)` and `FHE.select(ok, amount, 0)` purely on ciphertext.
- **Silent-Zero Over-Cap Protection:** If an employer or autonomous AI agent attempts an over-cap payout, the transaction succeeds on-chain and silently transfers **`0` cUSDC** — zero revert, zero cap leakage.
- **Selective Compliance:** Employers grant external auditors read-only decryption access to a **single payee** via `grantAuditorAccess(payee, auditor)` (`FHE.allow`) without revealing any other payee, and can optionally publish a **KMS-verified aggregate period total** (`FHE.makePubliclyDecryptable` + `FHE.checkSignatures`).

---

## Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   SealedPayroll Web App (React + Vite)                     │
│  @zama-fhe/sdk@3.10.0  •  @zama-fhe/react-sdk@3.10.0  •  wagmi  •  viem    │
│  [Employer View]  [Payee View]  [Auditor View]  [Agent Over-Cap Demo]      │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │ Encrypt euint64 + ZK Input Proof   │ EIP-712 Permit / KMS Decrypt
                    ▼                                    ▼
┌────────────────────────────────────────┐   ┌───────────────────────────────┐
│   PayrollTreasury.sol (BSC Testnet 97) │   │ Zama BSC Testnet Host & KMS   │
│   Inherits ZamaBscConfig, Ownable2Step │   │ Relayer: relayer.testnet.zama │
│   • setPayeeCap() / pay() / batchPay() │◄─►│ ACL / Executor / Input / KMS  │
│   • submitPayoutRequest() / approve()  │   └───────────────────────────────┘
│   • grantAuditorAccess() (FHE.allow)   │
│   • request/finalizeAggregateReveal()  │
└───────────────────┬────────────────────┘
                    │ FHE.allowTransient(actual, token)
                    │ confidentialTransferFrom(employer -> payee, actual)
                    ▼
┌────────────────────────────────────────┐
│  ERC-7984 cUSDCMock (BSC Testnet 97)   │
│  0xbD875FBC6048461f703691793049Da082CeF9e78
│  Underlying USDCMock: 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC
└────────────────────────────────────────┘
```

---

## What Stays Encrypted, What Is Public, and Who Can Decrypt

**Plain-language summary:** *payout amounts, caps, and running totals are encrypted. Who gets paid, when, and how many times are public.* Payees and agents can read their **own** cap. SealedPayroll does not hide the recipient graph or payment timing.

### State Variables

| Item | Type | Encrypted / Public | Who Can Decrypt | Notes |
| --- | --- | --- | --- | --- |
| `token` | `IERC7984` (immutable) | **PUBLIC** | Everyone | Payout token address. |
| `currentPeriodId`, `periodDuration`, `periodStart`, `periodEnd` | `uint64` | **PUBLIC** | Everyone | Period metadata. |
| `MAX_BATCH_SIZE` | `uint256` = **10** | **PUBLIC** | Everyone | Max payees per `batchPay`. |
| `_payees[payee].cap` | `euint64` | **ENCRYPTED** | Employer (`owner()`), that payee, auditors granted for that payee | `FHE.allowThis` + `FHE.allow` to owner, payee, and active auditors. |
| `_payees[payee].spent` | `euint64` | **ENCRYPTED** | Employer, that payee, granted auditors | New handle on every payout; active auditors inherit ACL automatically. |
| `_payees[payee].lastPaid` | `euint64` | **ENCRYPTED** | Employer, that payee, granted auditors | Actual amount transferred (`0` if capped). |
| `_payees[payee].periodId`, `lastPaidAt`, `payoutCount`, `active` | `uint64`/`uint32`/`bool` | **PUBLIC** | Everyone (via `getPayeePolicy`) | `payoutCount` and `lastPaidAt` also update on capped (zero) payouts. |
| `getPayees()` list | `address[]` | **PUBLIC** | Everyone | Recipient graph. |
| `authorizedAgents[addr]` | `bool` | **PUBLIC** | Everyone | Keepers/agents allowed to call `pay`, `batchPay`, `approvePayoutRequest`. |
| `isAuditorForPayee[payee][auditor]` | `bool` | **PUBLIC** | Everyone | Who the auditors are is public. |
| `usedInputProofs[hash]` | `bool` | **PUBLIC** | Everyone | Hash of `(msg.sender, address(this), inputProof)`; replay protection. |
| `_periodTotals[periodId]` | `euint64` | **ENCRYPTED** | Employer; **anyone** only after `requestAggregateReveal` | Auditors are **not** granted the aggregate. |
| `isPeriodRevealRequested`, `isPeriodTotalRevealed`, `revealedPeriodTotals` | `bool`/`uint64` | **PUBLIC** | Everyone | `revealedPeriodTotals` is cleartext once KMS-verified. |
| `nextRequestId`, `_requests[id]` | `uint256` / struct | `payee`, `createdAt`, `processed`: **PUBLIC**; `requestedAmount`: **ENCRYPTED** | Employer, requesting payee | Encrypted AI-agent / contractor payout requests. |
| ERC-7984 balances (`cUSDCMock`) | `euint64` | **ENCRYPTED** | Holder, per token ACL | Confidential token balances. |

### Roles — Who Can Decrypt What

| Role | Can Decrypt | Cannot Decrypt | Mechanism |
| --- | --- | --- | --- |
| **Employer (`owner()`)** | Every payee's `cap`, `spent`, `lastPaid`; `requestedAmount`s; period totals | — | `_grantPolicyACL` allows `owner()` on every handle |
| **Payee (human or AI agent)** | Its **own** `cap`, `spent`, `lastPaid`, and its own ERC-7984 balance | Any other payee's values; the aggregate | `FHE.allow(handle, payee)` (**a payee knows its own cap**) |
| **Auditor (per payee)** | That payee's `cap`, `spent`, `lastPaid` (current handles at grant time + new handles while authorized) | Other payees; the aggregate; new handles after `revokeAuditorAccess` | `grantAuditorAccess(payee, auditor)` |
| **Anyone / Public** | Aggregate period total **only after** `requestAggregateReveal` + valid `finalizeAggregateReveal` | Individual amounts | `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` |
| **Authorized agent / keeper** | Only what it encrypted itself (unless separately granted) | Caps and spent | Agents execute payouts but are **not** in the policy ACL |
| **Chain observers / BscScan** | Addresses, timing, counts, token, auditor list, gas, ciphertext handles | Any amount, cap, spent, or total | — |

### `FHE.allow` Revocation & Threat Model Limits
- **Permanent Historical ACL Grants:** `revokeAuditorAccess(payee, auditor)` stops ACL grants on *future* ciphertext handles (`test_13_ACL_RevokeAuditorStopsFutureHandles`). Handles already granted remain decryptable by that auditor forever by FHEVM protocol design.
- **Public Metadata:** Recipient addresses, payment timing/frequency, batch size, auditor list, and wrapping/unwrapping amounts (`USDCMock -> cUSDCMock`) are public. SealedPayroll is not a mixer.
- **Payee & Auditor Scope:** Payees know their own cap; granted auditors see `cap`, `spent`, and `lastPaid` for their granted payee.
- **Proof Replay & Underfunding Protection:** Consumed `inputProof` bytes are rejected on replay (`test_16`). Accounting uses the `euint64 transferred` handle returned by `ERC7984.confidentialTransferFrom`, so an underfunded employer silently moves `0` with exact accounting (`test_20`).

---

## Verified Stack & BSC Testnet (97) Configuration

- **Solidity:** `^0.8.24` (compiled with `solc 0.8.27`, `evm_version = "cancun"`)
- **Zama FHEVM:** `@fhevm/solidity@0.14.9` (`ZamaBscConfig`), `@fhevm/forge@0.14.2`
- **Confidential Token:** `@openzeppelin/confidential-contracts@0.5.3` (`IERC7984` / `ERC7984`)
- **Frontend:** React 19 + TypeScript + Vite 6 + `@zama-fhe/sdk@3.10.0` (`bscTestnet` preset) + `@zama-fhe/react-sdk@3.10.0` (`./wagmi`) + `wagmi@3.7.x` + `viem@2.x`
- **BSC Testnet Contracts:**
  - `cUSDCMock` (ERC-7984, 6 decimals): `0xbD875FBC6048461f703691793049Da082CeF9e78`
  - `USDCMock` (underlying ERC-20): `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`
  - Zama ACL: `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`
  - Zama FHEVMExecutor: `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`
  - Zama InputVerifier: `0xDd378841F0125656b97818d9d371e1027Df4c424`
  - Zama KMSVerifier: `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`
  - Zama Testnet Relayer: `https://relayer.testnet.zama.org`

---

## Quickstart (< 5 Minutes)

### 1. Contracts & FHEVM Test Suite
```bash
npm install --legacy-peer-deps
forge install foundry-rs/forge-std --no-git
forge test -vv --gas-report
```

### 2. Web Frontend
```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
# Or production build:
npm run build
```

The frontend opens directly in **Interactive Local Simulation Mode** so judges can run the **Agent Over-Cap Demo**, Employer, Payee, and Auditor workflows immediately without tBNB, or switch to **Live BSC Testnet Wallet** mode with MetaMask/Rabby on chain ID `97` to execute every flow end-to-end on-chain (`setOperator`, `setPayeeCap`, `pay`, `batchPay`, `setAgent`, `grantAuditorAccess`/`revokeAuditorAccess`, `submitPayoutRequest`/`approvePayoutRequest`, `requestAggregateReveal` + KMS `finalizeAggregateReveal`).

---

## Verified Test Results & Gas Report

All **25 / 25 Foundry FHEVM tests** pass (`forge test -vv --gas-report`, 0 failed, 0 skipped, ~464 ms):
- Core cap enforcement: initial state, encrypted cap setup, under-cap pay, exact-at-cap pay, **over-cap silent-zero pay**, cumulative cap exhaustion (60% + 40% + 1%).
- Agent & access control: authorized agent under/over-cap execution, unauthorized caller revert, revoked agent revert.
- ACL confidentiality & compliance: **cross-payee decryption denial**, unauthorized auditor denial, **per-payee `FHE.allow` auditor disclosure**, auditor revocation stopping future handles.
- Batch & edge cases: mixed under-cap + exact-cap + over-cap `batchPay()` (3 payees) with one shared proof, **max-size 10-payee `batchPay()`** (`test_25_BatchPay_MaxBatchSize10_GasAndMixedCaps`, mixing 5 under-cap and 5 over-cap payees in a single tx at **`7,527,660` gas** — safely under BSC Testnet's block gas limit), empty/mismatch/oversized batch reverts, proof replay revert, empty proof & zero-address reverts, inactive payee revert, lazy period rollover, underfunded employer accounting accuracy.
- Agent payout requests: encrypted `submitPayoutRequest` + homomorphic `approvePayoutRequest` (under-cap & over-cap).
- Aggregate reveal: valid KMS `FHE.checkSignatures` reveal, tampered cleartext revert, pre-request & double-finalize reverts.

### Observed Gas Report (`PayrollTreasury`)
- **Deployment Cost:** `2,913,380` gas (`13,829` bytes)

| Function | Min | Avg | Median | Max |
| --- | ---: | ---: | ---: | ---: |
| `setPayeeCap` | 22,116 | 378,218 | 404,508 | 404,532 |
| `pay` | 26,992 | 657,130 | 758,172 | 841,683 |
| `batchPay` (max = 10 payees) | 30,508 | 1,974,615 | 33,472 | 7,527,660 |
| `grantAuditorAccess` | 219,660 | 219,660 | 219,660 | 219,660 |
| `revokeAuditorAccess` | 21,800 | 21,800 | 21,800 | 21,800 |
| `submitPayoutRequest` | 210,338 | 218,894 | 218,894 | 227,450 |
| `approvePayoutRequest` | 21,192 | 519,341 | 756,049 | 780,784 |
| `requestAggregateReveal` | 110,735 | 110,735 | 110,735 | 110,735 |
| `finalizeAggregateReveal` | 26,108 | 26,303 | 26,108 | 27,072 |
| `advancePeriod` | 130,062 | 130,062 | 130,062 | 130,062 |

---

## Deploying to BSC Testnet (chainId 97)

1. Fund a dedicated testnet deployer key with **tBNB** from the BNB Smart Chain Testnet faucet (and mint/wrap `USDCMock` -> `cUSDCMock` for payroll funding).
2. Copy `.env.example` to `.env` and populate `DEPLOYER_PRIVATE_KEY` (never commit `.env`).
3. Deploy with Foundry:
```bash
source .env
forge script script/DeployPayrollTreasury.s.sol:DeployPayrollTreasury \
  --rpc-url "$BSC_TESTNET_RPC_URL" \
  --broadcast \
  --chain-id 97
```
4. Copy the deployed `PayrollTreasury` address into `frontend/.env.local` as `VITE_TREASURY_ADDRESS=0x...`.
5. As Employer, call `cUSDCMock.setOperator(treasuryAddress, maxUint48)` from the Employer View before running live payouts.

---

## Mainnet Readiness Path

- **Smart Contract Audit:** Review FHE HCU budgets per `batchPay` size (currently capped at `MAX_BATCH_SIZE = 10`, verified at `7,527,660` gas), ACL revocation UX, and ERC-7984 hook interactions.
- **Multisig Treasury:** Transfer `Ownable2Step` employer ownership to a Safe multisig on BNB Smart Chain mainnet when Zama BSC mainnet launches.
- **Indexing:** Add a Goldsky Turbo Pipeline for `PayoutExecuted`, `BatchPayoutExecuted`, and `AggregateTotalRevealed` events.

## License

MIT — see [LICENSE](./LICENSE).
