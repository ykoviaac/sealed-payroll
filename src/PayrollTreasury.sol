// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
interface IERC7984WrapperUnwrap {
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
    function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes calldata decryptionProof) external;
}
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title PayrollTreasury
 * @notice Confidential Payroll & AI-Agent Payout Treasury with encrypted per-payee spending caps,
 *         encrypted income-threshold proofs, and ERC-7984 unshielding back to USDCMock.
 * @dev Built for Zama Protocol on BNB Smart Chain Testnet (chainId 97) using ERC-7984 (cUSDCMock).
 *
 *      Confidentiality Model:
 *      - ENCRYPTED: per-payee caps, period-to-date spent, lifetime earned, last payout amount,
 *        transfer amounts, treasury/payee token balances (via ERC-7984), aggregate period totals,
 *        and encrypted income-threshold proof results (ebool).
 *      - PUBLIC: payee addresses, active flags, payout counts, timestamps, period IDs, token address.
 *      - POLICY ENFORCEMENT: pay() and batchPay() evaluate `FHE.le(spent + amount, cap)` and
 *        `FHE.select(ok, amount, 0)` purely on ciphertext. Over-cap payouts silently transfer 0
 *        without reverting or leaking cap thresholds.
 */
contract PayrollTreasury is ZamaBscConfig, Ownable2Step, ReentrancyGuard {
    /// @notice Maximum payees per batchPay call to stay safely within FHE HCU & block gas limits.
    uint256 public constant MAX_BATCH_SIZE = 10;

    /// @notice ERC-7984 confidential payout token (e.g., cUSDCMock on BSC Testnet).
    IERC7984 public immutable token;

    /// @notice Active payroll period counter (starts at 1).
    uint64 public currentPeriodId;

    /// @notice Duration of each payroll period in seconds.
    uint64 public periodDuration;

    /// @notice Start timestamp of the current period.
    uint64 public periodStart;

    /// @notice End timestamp of the current period.
    uint64 public periodEnd;

    struct PayeePolicy {
        euint64 cap;
        euint64 spent;
        euint64 lastPaid;
        uint64 periodId;
        uint64 lastPaidAt;
        uint32 payoutCount;
        bool active;
    }

    struct PayoutRequest {
        address payee;
        euint64 requestedAmount;
        uint64 createdAt;
        bool processed;
    }

    struct IncomeThresholdProof {
        address payee;
        address verifier;
        uint64 threshold;
        ebool result;
        uint64 createdAt;
        bool revealRequested;
        bool verified;
        bool attestedPassed;
    }

    /// @dev Per-payee encrypted policy and public metadata.
    mapping(address => PayeePolicy) private _payees;

    /// @dev Per-payee cumulative lifetime encrypted earnings through this treasury.
    mapping(address => euint64) private _lifetimeEarned;

    /// @dev List of registered payee addresses for UI enumeration.
    address[] private _payeeList;
    mapping(address => bool) private _isListed;

    /// @notice Authorized autonomous payroll agents / keepers allowed to execute pay() and batchPay().
    mapping(address => bool) public authorizedAgents;

    /// @notice Tracks per-payee auditor authorization (payee => auditor => active).
    /// @dev Revoking stops future handle grants; FHEVM ACL grants on historical handles are permanent.
    mapping(address => mapping(address => bool)) public isAuditorForPayee;

    /// @dev Active auditor list per payee so new ciphertext handles inherit ACL grants automatically.
    mapping(address => address[]) private _payeeAuditors;

    /// @dev Tracks consumed external input proofs to prevent proof replay.
    mapping(bytes32 => bool) public usedInputProofs;

    /// @dev Encrypted aggregate total paid per period.
    mapping(uint64 => euint64) private _periodTotals;

    /// @notice Whether a period's aggregate total has been marked publicly decryptable.
    mapping(uint64 => bool) public isPeriodRevealRequested;

    /// @notice Whether a period's aggregate total has been verified and finalized on-chain.
    mapping(uint64 => bool) public isPeriodTotalRevealed;

    /// @notice Verified cleartext aggregate total for a revealed period.
    mapping(uint64 => uint64) public revealedPeriodTotals;

    /// @notice Total number of agent payout requests submitted.
    uint256 public nextRequestId;

    /// @dev Stored encrypted payout requests from agent payees.
    mapping(uint256 => PayoutRequest) private _requests;

    /// @notice Total number of encrypted income-threshold proofs created.
    uint256 public nextIncomeProofId;

    /// @dev Stored encrypted income-threshold proofs.
    mapping(uint256 => IncomeThresholdProof) private _incomeProofs;

    /// @dev List of proof IDs created by each payee.
    mapping(address => uint256[]) private _payeeIncomeProofs;

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error InvalidPeriodDuration();
    error UnauthorizedCaller();
    error PayeeNotActive(address payee);
    error EmptyBatch();
    error BatchLengthMismatch();
    error BatchTooLarge(uint256 size, uint256 maxSize);
    error ProofAlreadyUsed(bytes32 proofHash);
    error EmptyProof();
    error InvalidPeriod(uint64 periodId);
    error RevealNotRequested(uint64 periodId);
    error PeriodAlreadyRevealed(uint64 periodId);
    error RequestNotFound(uint256 requestId);
    error RequestAlreadyProcessed(uint256 requestId);
    error IncomeProofNotFound(uint256 proofId);
    error IncomeProofAlreadyVerified(uint256 proofId);
    error IncomeProofRevealNotRequested(uint256 proofId);

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event PayeeConfigured(address indexed payee, bool active);
    event AgentUpdated(address indexed agent, bool authorized);
    event AuditorGranted(address indexed payee, address indexed auditor);
    event AuditorRevoked(address indexed payee, address indexed auditor);
    event PayoutExecuted(
        address indexed payee,
        address indexed executor,
        uint64 indexed periodId,
        uint32 payoutCount
    );
    event BatchPayoutExecuted(address indexed executor, uint64 indexed periodId, uint256 count);
    event PeriodAdvanced(uint64 indexed newPeriodId, uint64 start, uint64 end);
    event AggregateRevealRequested(uint64 indexed periodId, bytes32 totalHandle);
    event AggregateTotalRevealed(uint64 indexed periodId, uint64 cleartextTotal);
    event PayoutRequestSubmitted(uint256 indexed requestId, address indexed payee);
    event PayoutRequestApproved(uint256 indexed requestId, address indexed payee, address indexed approver);
    event IncomeThresholdProofCreated(
        uint256 indexed proofId,
        address indexed payee,
        address indexed verifier,
        uint64 threshold,
        bytes32 resultHandle
    );
    event IncomeProofRevealRequested(uint256 indexed proofId, bytes32 resultHandle);
    event IncomeProofVerified(
        uint256 indexed proofId,
        address indexed payee,
        uint64 threshold,
        bool passed
    );
    event SalaryUnshieldRequested(
        address indexed payee,
        address indexed recipient,
        bytes32 indexed unwrapRequestId
    );
    event SalaryUnshieldFinalized(bytes32 indexed unwrapRequestId, uint64 cleartextAmount);

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------

    modifier onlyEmployerOrAgent() {
        if (msg.sender != owner() && !authorizedAgents[msg.sender]) {
            revert UnauthorizedCaller();
        }
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address token_, address employer_, uint64 periodDuration_) Ownable(employer_) {
        if (token_ == address(0) || employer_ == address(0)) revert ZeroAddress();
        if (periodDuration_ == 0) revert InvalidPeriodDuration();

        token = IERC7984(token_);
        periodDuration = periodDuration_;
        currentPeriodId = 1;
        periodStart = uint64(block.timestamp);
        periodEnd = uint64(block.timestamp) + periodDuration_;

        euint64 zeroTotal = FHE.asEuint64(0);
        FHE.allowThis(zeroTotal);
        FHE.allow(zeroTotal, employer_);
        _periodTotals[1] = zeroTotal;
    }

    // -------------------------------------------------------------------------
    // Employer Administration
    // -------------------------------------------------------------------------

    /**
     * @notice Adds a new payee or updates an existing payee's encrypted per-period cap.
     * @param payee Recipient address (human contractor or autonomous AI agent wallet).
     * @param encCap Encrypted uint64 cap for the payee per period.
     * @param inputProof Zama input proof binding encCap to (address(this), msg.sender).
     */
    function setPayeeCap(
        address payee,
        externalEuint64 encCap,
        bytes calldata inputProof
    ) external onlyOwner {
        if (payee == address(0)) revert ZeroAddress();
        _consumeProof(inputProof);

        euint64 capHandle = FHE.fromExternal(encCap, inputProof);
        PayeePolicy storage policy = _payees[payee];

        policy.cap = capHandle;
        policy.active = true;

        if (!_isListed[payee]) {
            _isListed[payee] = true;
            _payeeList.push(payee);
        }

        if (!FHE.isInitialized(policy.spent) || policy.periodId != currentPeriodId) {
            euint64 zeroSpent = FHE.asEuint64(0);
            policy.spent = zeroSpent;
            policy.periodId = currentPeriodId;
            _grantPolicyACL(payee, zeroSpent);
        }

        if (!FHE.isInitialized(policy.lastPaid)) {
            euint64 zeroLast = FHE.asEuint64(0);
            policy.lastPaid = zeroLast;
            _grantPolicyACL(payee, zeroLast);
        }

        if (!FHE.isInitialized(_lifetimeEarned[payee])) {
            euint64 zeroLife = FHE.asEuint64(0);
            _lifetimeEarned[payee] = zeroLife;
            _grantPolicyACL(payee, zeroLife);
        }

        _grantPolicyACL(payee, capHandle);
        emit PayeeConfigured(payee, true);
    }

    /**
     * @notice Activates or deactivates a registered payee without erasing historical handles.
     */
    function setPayeeActive(address payee, bool active) external onlyOwner {
        if (payee == address(0)) revert ZeroAddress();
        if (!_isListed[payee]) revert PayeeNotActive(payee);
        _payees[payee].active = active;
        emit PayeeConfigured(payee, active);
    }

    /**
     * @notice Authorizes or revokes an autonomous payroll agent/keeper.
     */
    function setAgent(address agent, bool authorized) external onlyOwner {
        if (agent == address(0)) revert ZeroAddress();
        authorizedAgents[agent] = authorized;
        emit AgentUpdated(agent, authorized);
    }

    /**
     * @notice Convenience helper to revoke an agent's payout execution permission.
     */
    function revokeAgent(address agent) external onlyOwner {
        if (agent == address(0)) revert ZeroAddress();
        authorizedAgents[agent] = false;
        emit AgentUpdated(agent, false);
    }

    /**
     * @notice Grants an auditor read-only decryption access to a SINGLE payee's encrypted policy.
     * @dev Uses FHE.allow on only the specified payee's handles; other payees remain completely opaque.
     */
    function grantAuditorAccess(address payee, address auditor) external onlyOwner {
        if (payee == address(0) || auditor == address(0)) revert ZeroAddress();
        if (!_isListed[payee]) revert PayeeNotActive(payee);

        if (!isAuditorForPayee[payee][auditor]) {
            isAuditorForPayee[payee][auditor] = true;
            _payeeAuditors[payee].push(auditor);
        }

        PayeePolicy storage policy = _payees[payee];
        if (FHE.isInitialized(policy.cap)) FHE.allow(policy.cap, auditor);
        if (FHE.isInitialized(policy.spent)) FHE.allow(policy.spent, auditor);
        if (FHE.isInitialized(policy.lastPaid)) FHE.allow(policy.lastPaid, auditor);
        if (FHE.isInitialized(_lifetimeEarned[payee])) FHE.allow(_lifetimeEarned[payee], auditor);

        emit AuditorGranted(payee, auditor);
    }

    /**
     * @notice Revokes an auditor from receiving ACL grants on FUTURE handles for a payee.
     * @dev Note: FHEVM ACL grants on already-issued historical ciphertext handles are permanent.
     */
    function revokeAuditorAccess(address payee, address auditor) external onlyOwner {
        if (payee == address(0) || auditor == address(0)) revert ZeroAddress();
        isAuditorForPayee[payee][auditor] = false;
        emit AuditorRevoked(payee, auditor);
    }

    /**
     * @notice Advances to a new payroll period, resetting per-payee spend lazily on next payout.
     */
    function advancePeriod() external onlyOwner {
        currentPeriodId += 1;
        periodStart = uint64(block.timestamp);
        periodEnd = uint64(block.timestamp) + periodDuration;

        euint64 zeroTotal = FHE.asEuint64(0);
        FHE.allowThis(zeroTotal);
        FHE.allow(zeroTotal, owner());
        _periodTotals[currentPeriodId] = zeroTotal;

        emit PeriodAdvanced(currentPeriodId, periodStart, periodEnd);
    }

    // -------------------------------------------------------------------------
    // Confidential Payouts (Homomorphic Cap Enforcement)
    // -------------------------------------------------------------------------

    /**
     * @notice Executes a confidential payout enforcing the payee's encrypted cap on ciphertext.
     * @dev If `spent + amount > cap` (or overflows uint64), `FHE.select` silently sets transfer
     *      amount to 0 without reverting or leaking the cap threshold.
     */
    function pay(
        address payee,
        externalEuint64 encAmount,
        bytes calldata inputProof
    ) external nonReentrant onlyEmployerOrAgent {
        if (payee == address(0)) revert ZeroAddress();
        _consumeProof(inputProof);

        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        _executePay(payee, amount);
    }

    /**
     * @notice Executes confidential payouts for up to MAX_BATCH_SIZE payees using one shared proof.
     * @dev Mixed under-cap and over-cap payees are handled in a single tx: under-cap payees receive
     *      their encrypted amount while over-cap payees silently receive 0.
     */
    function batchPay(
        address[] calldata payees,
        externalEuint64[] calldata encAmounts,
        bytes calldata inputProof
    ) external nonReentrant onlyEmployerOrAgent {
        uint256 len = payees.length;
        if (len == 0) revert EmptyBatch();
        if (len != encAmounts.length) revert BatchLengthMismatch();
        if (len > MAX_BATCH_SIZE) revert BatchTooLarge(len, MAX_BATCH_SIZE);

        _consumeProof(inputProof);

        for (uint256 i = 0; i < len; ++i) {
            if (payees[i] == address(0)) revert ZeroAddress();
            euint64 amount = FHE.fromExternal(encAmounts[i], inputProof);
            _executePay(payees[i], amount);
        }

        emit BatchPayoutExecuted(msg.sender, currentPeriodId, len);
    }

    // -------------------------------------------------------------------------
    // AI-Agent Payout Request Flow
    // -------------------------------------------------------------------------

    /**
     * @notice Allows an active payee (e.g., an AI agent) to submit an encrypted payout request.
     */
    function submitPayoutRequest(
        externalEuint64 encAmount,
        bytes calldata inputProof
    ) external returns (uint256 requestId) {
        if (!_payees[msg.sender].active) revert PayeeNotActive(msg.sender);
        _consumeProof(inputProof);

        euint64 reqAmount = FHE.fromExternal(encAmount, inputProof);
        FHE.allowThis(reqAmount);
        FHE.allow(reqAmount, owner());
        FHE.allow(reqAmount, msg.sender);

        requestId = nextRequestId++;
        _requests[requestId] = PayoutRequest({
            payee: msg.sender,
            requestedAmount: reqAmount,
            createdAt: uint64(block.timestamp),
            processed: false
        });

        emit PayoutRequestSubmitted(requestId, msg.sender);
    }

    /**
     * @notice Approves a pending agent payout request, enforcing the encrypted cap homomorphically.
     */
    function approvePayoutRequest(uint256 requestId) external nonReentrant onlyEmployerOrAgent {
        if (requestId >= nextRequestId) revert RequestNotFound(requestId);
        PayoutRequest storage req = _requests[requestId];
        if (req.processed) revert RequestAlreadyProcessed(requestId);

        req.processed = true;
        _executePay(req.payee, req.requestedAmount);

        emit PayoutRequestApproved(requestId, req.payee, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Encrypted Income-Threshold Proof (Landlord / Lender Attestation)
    // -------------------------------------------------------------------------

    /**
     * @notice Proves the caller's cumulative encrypted payroll earnings are >= `threshold`
     *         without revealing their exact salary.
     * @dev Evaluates `FHE.ge(lifetimeEarned, threshold)` purely on ciphertext. Grants ACL on the
     *      resulting `ebool` to the caller and `verifier` (if non-zero). Optionally, the caller
     *      may later call `requestIncomeProofReveal` + `finalizeIncomeProofReveal` to store a
     *      KMS-verified boolean attestation on-chain.
     * @param threshold Cleartext threshold in 6-decimal USDC units (e.g. 3000_000000 for $3,000).
     * @param verifier Optional landlord/lender/auditor address granted private decryption access.
     * @return proofId Sequential ID of the stored income-threshold proof.
     */
    function proveIncomeAbove(
        uint64 threshold,
        address verifier
    ) external returns (uint256 proofId) {
        euint64 earned = _lifetimeEarned[msg.sender];
        if (!FHE.isInitialized(earned)) {
            earned = FHE.asEuint64(0);
        }

        ebool passed = FHE.ge(earned, FHE.asEuint64(threshold));
        FHE.allowThis(passed);
        FHE.allow(passed, msg.sender);
        if (verifier != address(0)) {
            FHE.allow(passed, verifier);
        }

        proofId = nextIncomeProofId++;
        _incomeProofs[proofId] = IncomeThresholdProof({
            payee: msg.sender,
            verifier: verifier,
            threshold: threshold,
            result: passed,
            createdAt: uint64(block.timestamp),
            revealRequested: false,
            verified: false,
            attestedPassed: false
        });
        _payeeIncomeProofs[msg.sender].push(proofId);

        emit IncomeThresholdProofCreated(
            proofId,
            msg.sender,
            verifier,
            threshold,
            ebool.unwrap(passed)
        );
    }

    /**
     * @notice Marks a payee's encrypted income-threshold proof boolean as publicly decryptable
     *         so anyone can finalize a KMS-verified on-chain attestation without learning the salary.
     */
    function requestIncomeProofReveal(uint256 proofId) external {
        if (proofId >= nextIncomeProofId) revert IncomeProofNotFound(proofId);
        IncomeThresholdProof storage proof = _incomeProofs[proofId];
        if (msg.sender != proof.payee) revert UnauthorizedCaller();
        if (proof.verified) revert IncomeProofAlreadyVerified(proofId);

        FHE.makePubliclyDecryptable(proof.result);
        proof.revealRequested = true;

        emit IncomeProofRevealRequested(proofId, ebool.unwrap(proof.result));
    }

    /**
     * @notice Verifies the Zama KMS decryption proof for an income-threshold boolean and records
     *         the attested true/false result on-chain.
     */
    function finalizeIncomeProofReveal(
        uint256 proofId,
        bool cleartextPassed,
        bytes calldata decryptionProof
    ) external {
        if (proofId >= nextIncomeProofId) revert IncomeProofNotFound(proofId);
        IncomeThresholdProof storage proof = _incomeProofs[proofId];
        if (!proof.revealRequested) revert IncomeProofRevealNotRequested(proofId);
        if (proof.verified) revert IncomeProofAlreadyVerified(proofId);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(proof.result);

        FHE.checkSignatures(handles, abi.encode(cleartextPassed), decryptionProof);

        proof.verified = true;
        proof.attestedPassed = cleartextPassed;

        emit IncomeProofVerified(proofId, proof.payee, proof.threshold, cleartextPassed);
    }

    // -------------------------------------------------------------------------
    // Unshielding Confidential cUSDC Back to Plain USDCMock
    // -------------------------------------------------------------------------

    /**
     * @notice Initiates an ERC-7984 wrapper unwrap from shielded cUSDC back to plain USDCMock.
     * @dev Caller must first authorize this treasury via `cUSDCMock.setOperator(address(this), until)`,
     *      or call `cUSDCMock.unwrap` directly. Returns the `unwrapRequestId` needed for `finalizeUnshield`.
     */
    function unshieldSalary(
        externalEuint64 encAmount,
        bytes calldata inputProof,
        address recipient
    ) external nonReentrant returns (bytes32 unwrapRequestId) {
        if (recipient == address(0)) revert ZeroAddress();
        _consumeProof(inputProof);

        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        FHE.allowTransient(amount, address(token));

        unwrapRequestId = IERC7984WrapperUnwrap(address(token)).unwrap(
            msg.sender,
            recipient,
            amount
        );

        emit SalaryUnshieldRequested(msg.sender, recipient, unwrapRequestId);
    }

    /**
     * @notice Finalizes an ERC-7984 unwrap request with a Zama KMS decryption proof,
     *         releasing plain USDCMock to the requested recipient.
     */
    function finalizeUnshield(
        bytes32 unwrapRequestId,
        uint64 cleartextAmount,
        bytes calldata decryptionProof
    ) external nonReentrant {
        IERC7984WrapperUnwrap(address(token)).finalizeUnwrap(
            unwrapRequestId,
            cleartextAmount,
            decryptionProof
        );

        emit SalaryUnshieldFinalized(unwrapRequestId, cleartextAmount);
    }

    // -------------------------------------------------------------------------
    // Optional Aggregate Period Total Public Reveal (KMS-Verified)
    // -------------------------------------------------------------------------

    /**
     * @notice Marks a period's encrypted aggregate total as publicly decryptable via Zama KMS.
     * @dev Individual salaries remain completely private; only the aggregate sum handle is exposed.
     */
    function requestAggregateReveal(uint64 periodId) external onlyOwner {
        if (periodId == 0 || periodId > currentPeriodId) revert InvalidPeriod(periodId);
        if (isPeriodTotalRevealed[periodId]) revert PeriodAlreadyRevealed(periodId);

        euint64 totalHandle = _periodTotals[periodId];
        FHE.makePubliclyDecryptable(totalHandle);
        isPeriodRevealRequested[periodId] = true;

        emit AggregateRevealRequested(periodId, euint64.unwrap(totalHandle));
    }

    /**
     * @notice Verifies KMS decryption proof and stores the cleartext aggregate total on-chain.
     */
    function finalizeAggregateReveal(
        uint64 periodId,
        uint64 cleartextTotal,
        bytes calldata decryptionProof
    ) external {
        if (periodId == 0 || periodId > currentPeriodId) revert InvalidPeriod(periodId);
        if (!isPeriodRevealRequested[periodId]) revert RevealNotRequested(periodId);
        if (isPeriodTotalRevealed[periodId]) revert PeriodAlreadyRevealed(periodId);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint64.unwrap(_periodTotals[periodId]);

        FHE.checkSignatures(handles, abi.encode(cleartextTotal), decryptionProof);

        revealedPeriodTotals[periodId] = cleartextTotal;
        isPeriodTotalRevealed[periodId] = true;

        emit AggregateTotalRevealed(periodId, cleartextTotal);
    }

    // -------------------------------------------------------------------------
    // View Helpers
    // -------------------------------------------------------------------------

    function getPayeePolicy(address payee)
        external
        view
        returns (
            euint64 cap,
            euint64 spent,
            euint64 lastPaid,
            uint64 periodId,
            uint64 lastPaidAt,
            uint32 payoutCount,
            bool active
        )
    {
        PayeePolicy storage p = _payees[payee];
        return (p.cap, p.spent, p.lastPaid, p.periodId, p.lastPaidAt, p.payoutCount, p.active);
    }

    function getLifetimeEarned(address payee) external view returns (euint64) {
        return _lifetimeEarned[payee];
    }

    function getPeriodTotalHandle(uint64 periodId) external view returns (euint64) {
        return _periodTotals[periodId];
    }

    function getPayees() external view returns (address[] memory) {
        return _payeeList;
    }

    function getPayoutRequest(uint256 requestId)
        external
        view
        returns (address payee, euint64 requestedAmount, uint64 createdAt, bool processed)
    {
        if (requestId >= nextRequestId) revert RequestNotFound(requestId);
        PayoutRequest storage req = _requests[requestId];
        return (req.payee, req.requestedAmount, req.createdAt, req.processed);
    }

    function getIncomeProof(uint256 proofId)
        external
        view
        returns (
            address payee,
            address verifier,
            uint64 threshold,
            ebool result,
            uint64 createdAt,
            bool revealRequested,
            bool verified,
            bool attestedPassed
        )
    {
        if (proofId >= nextIncomeProofId) revert IncomeProofNotFound(proofId);
        IncomeThresholdProof storage proof = _incomeProofs[proofId];
        return (
            proof.payee,
            proof.verifier,
            proof.threshold,
            proof.result,
            proof.createdAt,
            proof.revealRequested,
            proof.verified,
            proof.attestedPassed
        );
    }

    function getPayeeIncomeProofIds(address payee) external view returns (uint256[] memory) {
        return _payeeIncomeProofs[payee];
    }

    // -------------------------------------------------------------------------
    // Internal Logic
    // -------------------------------------------------------------------------

    function _executePay(address payee, euint64 amount) internal {
        PayeePolicy storage policy = _payees[payee];
        if (!policy.active) revert PayeeNotActive(payee);

        // Lazy period rollover for payee's spent counter.
        euint64 currentSpent = policy.periodId == currentPeriodId ? policy.spent : FHE.asEuint64(0);
        if (policy.periodId != currentPeriodId) {
            policy.periodId = currentPeriodId;
        }

        // Homomorphic overflow-safe cap check: (currentSpent + amount >= currentSpent) && (currentSpent + amount <= cap)
        euint64 candidateSpent = FHE.add(currentSpent, amount);
        ebool noOverflow = FHE.ge(candidateSpent, currentSpent);
        ebool withinCap = FHE.le(candidateSpent, policy.cap);
        ebool ok = FHE.and(noOverflow, withinCap);

        // Silent-zero selection on ciphertext: over-cap requests transfer 0 without reverting.
        euint64 actual = FHE.select(ok, amount, FHE.asEuint64(0));

        // Grant transient allowance to ERC-7984 token and transfer from employer (owner) to payee.
        // Using the returned `transferred` handle keeps accounting accurate even if employer balance is underfunded.
        FHE.allowTransient(actual, address(token));
        euint64 transferred = token.confidentialTransferFrom(owner(), payee, actual);

        euint64 updatedSpent = FHE.add(currentSpent, transferred);
        policy.spent = updatedSpent;
        policy.lastPaid = transferred;
        policy.lastPaidAt = uint64(block.timestamp);
        policy.payoutCount += 1;

        euint64 prevLifetime = FHE.isInitialized(_lifetimeEarned[payee])
            ? _lifetimeEarned[payee]
            : FHE.asEuint64(0);
        euint64 updatedLifetime = FHE.add(prevLifetime, transferred);
        _lifetimeEarned[payee] = updatedLifetime;

        _grantPolicyACL(payee, updatedSpent);
        _grantPolicyACL(payee, transferred);
        _grantPolicyACL(payee, updatedLifetime);

        euint64 updatedPeriodTotal = FHE.add(_periodTotals[currentPeriodId], transferred);
        FHE.allowThis(updatedPeriodTotal);
        FHE.allow(updatedPeriodTotal, owner());
        _periodTotals[currentPeriodId] = updatedPeriodTotal;

        emit PayoutExecuted(payee, msg.sender, currentPeriodId, policy.payoutCount);
    }

    function _grantPolicyACL(address payee, euint64 handle) internal {
        FHE.allowThis(handle);
        FHE.allow(handle, owner());
        FHE.allow(handle, payee);

        address[] storage auditors = _payeeAuditors[payee];
        uint256 len = auditors.length;
        for (uint256 i = 0; i < len; ++i) {
            address auditor = auditors[i];
            if (isAuditorForPayee[payee][auditor]) {
                FHE.allow(handle, auditor);
            }
        }
    }

    function _consumeProof(bytes calldata inputProof) internal {
        if (inputProof.length == 0) revert EmptyProof();
        bytes32 proofHash = keccak256(abi.encode(msg.sender, address(this), inputProof));
        if (usedInputProofs[proofHash]) revert ProofAlreadyUsed(proofHash);
        usedInputProofs[proofHash] = true;
    }
}
