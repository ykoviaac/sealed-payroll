# SealedPayroll

**Confidential Payroll & AI-Agent Payout Treasury with Encrypted Spending Policies**
Built for the **BNB Privacy Hackathon — Zama Confidential Onchain Finance Track** on **BNB Smart Chain Testnet (chainId `97`)**.

**Source code:** [github.com/ykoviaac/sealed-payroll](https://github.com/ykoviaac/sealed-payroll)


## Live BSC Testnet (Chain 97) Verification & On-Chain Proof Ledger

- **PayrollTreasury v2 (Active, Sourcify `exact_match`):** [`0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09`](https://testnet.bscscan.com/address/0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09) ([Sourcify Verified Source](https://repo.sourcify.dev/97/0x9377dE4D14745B7Fed1FC5902bad2122d1Ef9A09))
- **Official Zama `cUSDCMock` (ERC-7984 Wrapper):** [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78)
- **Underlying `USDCMock` (ERC-20, 6 decimals):** [`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC)
- **Legacy PayrollTreasury v1:** [`0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a`](https://testnet.bscscan.com/address/0x5bB614C987D9e7Af63E8819710e6A2cdA0Bc854a)
- **Default App Mode:** Opens in **Live BSC Testnet Mode** (reading real contract state & KMS-verified receipts via public RPC) with a one-click **No-Wallet Judge Mode** for zero-MetaMask interactive walkthroughs.
- **Reproducible Verification:** Run `bash scripts/verify.sh` to execute all **31 Foundry FHEVM unit/integration tests**, **4 live BSC Testnet fork tests**, the **frontend TypeScript + Vite production build**, and live RPC receipt verification of all **17 BSC Testnet transactions** into `evidence/run.json`.

### Verified BSC Testnet FHEVM Execution Ledger (`evidence/onchain-proof.json`)

| Step | Action | Block | Verified BscScan Tx |
|---|---|---:|---|
| `01_deploy_treasury_v2` | Deploy upgraded PayrollTreasury v2 (income-threshold proofs + ERC-7984 unshielding) on BSC Testnet | `150790346` | [`0xdce5ae5f...255bd143`](https://testnet.bscscan.com/tx/0xdce5ae5fe7c5be5d38bb462ff93f5c800b9481d32378cec188e9d9b3255bd143) |
| `02_fund_employee1_gas` | Fund ephemeral Employee #1 wallet with 0.008 tBNB for on-chain FHE threshold proof & unshielding | `150790624` | [`0x27dd3685...4e1adcbc`](https://testnet.bscscan.com/tx/0x27dd368561bca498c87dc21e5ec30549a2ab5bdff5483eb66caf10744e1adcbc) |
| `03_mint_usdc_mock` | Mint 25,000 plain USDCMock to Employer wallet | `150790634` | [`0x55b9e371...b80e11ee`](https://testnet.bscscan.com/tx/0x55b9e371e380aedce603ed32fb47e970d2df091b73ef7175cbd73c71b80e11ee) |
| `04_approve_usdc_for_wrap` | Approve cUSDCMock wrapper to pull 25,000 USDCMock | `150790644` | [`0xc1453b95...07f5db63`](https://testnet.bscscan.com/tx/0xc1453b95e637902b2b21df2365ade4b79de0db153fa893e00a73d59c07f5db63) |
| `05_shield_wrap_cusdc` | Shield 25,000 USDCMock into confidential ERC-7984 cUSDCMock | `150790652` | [`0x7aeb4772...621fb2db`](https://testnet.bscscan.com/tx/0x7aeb4772a6c270ef34e96f68011a8079f5c6f1e01e6d067571f279d5621fb2db) |
| `06_set_treasury_operator` | Authorize PayrollTreasury v2 as ERC-7984 operator on Employer cUSDCMock balance | `150790662` | [`0x7720a221...a611b36b`](https://testnet.bscscan.com/tx/0x7720a221cbeb04228073b2cd0432082b52dfe5bf110ebbac1d3ce68da611b36b) |
| `07_set_payee1_encrypted_cap` | Set encrypted per-period spending cap ($5,000 ciphertext) for Employee #1 via Zama FHE | `150790686` | [`0x3634dcda...9fd61c1f`](https://testnet.bscscan.com/tx/0x3634dcda7c56e1048140f1275aa36b6dbdbeaa1a59b022d9a7a5cce29fd61c1f) |
| `08_set_payee2_encrypted_cap` | Set encrypted per-period spending cap ($3,000 ciphertext) for Employee #2 via Zama FHE | `150790706` | [`0xa91addbe...f0840c36`](https://testnet.bscscan.com/tx/0xa91addbe30aefd75c55ea697b9b30b66f7faccb2e0dcc3ca58a58223f0840c36) |
| `09_pay_employee1_under_cap` | Execute confidential pay() of $3,500 encrypted cUSDC to Employee #1 (within $5,000 cap) | `150790724` | [`0x6c3c062b...f1108490`](https://testnet.bscscan.com/tx/0x6c3c062bc88d1ac49e3ff2831ede08fac6a47d032ef7e9ab86e7dc1ff1108490) |
| `10_pay_employee1_over_cap_silent_zero` | Attempt over-cap $2,500 payout ($3,500+$2,500 > $5,000 cap): succeeds on-chain without reverting, silently transfers 0 via FHE.select | `150790743` | [`0xf6685dc8...ab51127e`](https://testnet.bscscan.com/tx/0xf6685dc8e1fde65183fc64316a2c3bc9a97400824f540c06eb67814cab51127e) |
| `11_batch_pay_two_employees` | Execute confidential batchPay() to Employee #1 ($1,000) and Employee #2 ($1,500) in a single FHE tx | `150790761` | [`0x76a54026...18bbd09f`](https://testnet.bscscan.com/tx/0x76a54026d39fa6b743345b00957a844124b444afa2537044181b9be218bbd09f) |
| `12_grant_auditor_selective_disclosure` | Grant Auditor read-only FHE ACL disclosure for Employee #1 only (Employee #2 remains opaque) | `150790770` | [`0x4014cffc...702bea02`](https://testnet.bscscan.com/tx/0x4014cffc206db09c108011e034c567dbfd29ac05a2fd04df153f0734702bea02) |
| `13_prove_income_above_threshold` | Employee #1 proves encrypted lifetime earnings >= $3,000 to Auditor via FHE.ge without revealing exact $4,500 salary | `150790779` | [`0x3e512952...bd47fa60`](https://testnet.bscscan.com/tx/0x3e5129524523f2cc127ea374422ce201a5a9eebbcd6cb322406ec86fbd47fa60) |
| `14_request_income_proof_reveal` | Employee #1 marks income-threshold boolean handle publicly decryptable for on-chain KMS attestation | `150790789` | [`0x4c6f2b0f...e93ceca1`](https://testnet.bscscan.com/tx/0x4c6f2b0fb6d800b2a4cda30bf912e65b2e1600a60e969893c8792949e93ceca1) |
| `15_finalize_income_proof_kms` | Finalize KMS-verified boolean attestation on-chain (income >= $3,000: TRUE) without revealing exact $4,500 salary | `150791242` | [`0x0edb9cde...207e033a`](https://testnet.bscscan.com/tx/0x0edb9cde799e60005bfee106e9a4ac78349c32c6310f6d5850658869207e033a) |
| `16_employee1_set_operator_for_unshield` | Employee #1 authorizes PayrollTreasury v2 as ERC-7984 operator for salary unshielding | `150790798` | [`0x16de50f5...6bc954bf`](https://testnet.bscscan.com/tx/0x16de50f5f892e9623ec850398c6613aa1f4ceeff255ef0d43326073b6bc954bf) |
| `17_unshield_salary_to_usdc` | Employee #1 initiates unshieldSalary() of $1,000 shielded cUSDC back to plain USDCMock | `150790817` | [`0x9c51d1ab...eab60fb1`](https://testnet.bscscan.com/tx/0x9c51d1abc7a40fc685b47cbe28f6c9cc27eac8a0e2bbea4eb365a72aeab60fb1) |

---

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
