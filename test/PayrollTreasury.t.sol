// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm, EncryptedInput, TypedValue} from "@fhevm/forge/TestFhevm.sol";
import {ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {PayrollTreasury} from "../src/PayrollTreasury.sol";
import {MockERC7984Token} from "../src/mocks/MockERC7984Token.sol";

contract PayrollTreasuryTest is TestFhevm {
    uint64 internal constant USDC = 1_000_000; // 6 decimals
    uint64 internal constant PERIOD_DURATION = 30 days;

    MockERC7984Token internal token;
    PayrollTreasury internal treasury;

    uint256 internal employerPk = 0xA11CE;
    uint256 internal payeeAPk = 0xB0B01;
    uint256 internal payeeBPk = 0xB0B02;
    uint256 internal payeeCPk = 0xB0B03;
    uint256 internal agentPk = 0xA6E17;
    uint256 internal auditorPk = 0xAD170;
    uint256 internal strangerPk = 0x57A16;

    address internal employer;
    address internal payeeA;
    address internal payeeB;
    address internal payeeC;
    address internal agent;
    address internal auditor;
    address internal stranger;

    function setUp() public override {
        super.setUp();

        employer = vm.addr(employerPk);
        payeeA = vm.addr(payeeAPk);
        payeeB = vm.addr(payeeBPk);
        payeeC = vm.addr(payeeCPk);
        agent = vm.addr(agentPk);
        auditor = vm.addr(auditorPk);
        stranger = vm.addr(strangerPk);

        token = new MockERC7984Token();
        treasury = new PayrollTreasury(address(token), employer, PERIOD_DURATION);

        // Mint 100,000 cUSDC to employer and authorize treasury as ERC-7984 operator
        token.mint(employer, 100_000 * USDC);
        vm.prank(employer);
        token.setOperator(address(treasury), type(uint48).max);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    function _setCap(address payee, uint64 capAmount) internal {
        (externalEuint64 encCap, bytes memory proof) = encryptUint64(capAmount, address(treasury), employer);
        vm.prank(employer);
        treasury.setPayeeCap(payee, encCap, proof);
    }

    function _payAs(address caller, address payee, uint64 amount) internal {
        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(amount, address(treasury), caller);
        vm.prank(caller);
        treasury.pay(payee, encAmt, proof);
    }

    function _balanceOf(address holder, uint256 holderPk) internal returns (uint64) {
        euint64 bal = token.confidentialBalanceOf(holder);
        return decrypt(bal, address(token), holderPk);
    }

    // -------------------------------------------------------------------------
    // 1. Core Setup & Cap Enforcement Tests
    // -------------------------------------------------------------------------

    function test_01_ConstructorAndInitialState() public {
        assertEq(address(treasury.token()), address(token));
        assertEq(treasury.owner(), employer);
        assertEq(treasury.currentPeriodId(), 1);
        assertEq(treasury.periodDuration(), PERIOD_DURATION);
        assertEq(treasury.periodEnd(), treasury.periodStart() + PERIOD_DURATION);

        euint64 totalHandle = treasury.getPeriodTotalHandle(1);
        assertEq(decrypt(totalHandle, address(treasury), employerPk), 0);
    }

    function test_02_SetPayeeCap_StoresEncryptedCapAndGrantsACL() public {
        _setCap(payeeA, 5_000 * USDC);

        (euint64 cap, euint64 spent, euint64 lastPaid, uint64 periodId,, uint32 count, bool active) =
            treasury.getPayeePolicy(payeeA);

        assertTrue(active);
        assertEq(periodId, 1);
        assertEq(count, 0);

        // Both employer and Payee A can decrypt
        assertEq(decrypt(cap, address(treasury), employerPk), 5_000 * USDC);
        assertEq(decrypt(cap, address(treasury), payeeAPk), 5_000 * USDC);
        assertEq(decrypt(spent, address(treasury), payeeAPk), 0);
        assertEq(decrypt(lastPaid, address(treasury), payeeAPk), 0);

        address[] memory list = treasury.getPayees();
        assertEq(list.length, 1);
        assertEq(list[0], payeeA);
    }

    function test_03_Pay_UnderCapSucceedsAndTransfersExactAmount() public {
        _setCap(payeeA, 5_000 * USDC);
        _payAs(employer, payeeA, 2_250 * USDC);

        (, euint64 spent, euint64 lastPaid,,, uint32 count,) = treasury.getPayeePolicy(payeeA);
        assertEq(count, 1);
        assertEq(decrypt(spent, address(treasury), payeeAPk), 2_250 * USDC);
        assertEq(decrypt(lastPaid, address(treasury), payeeAPk), 2_250 * USDC);
        assertEq(_balanceOf(payeeA, payeeAPk), 2_250 * USDC);
        assertEq(_balanceOf(employer, employerPk), 97_750 * USDC);
        assertEq(decrypt(treasury.getPeriodTotalHandle(1), address(treasury), employerPk), 2_250 * USDC);
    }

    function test_04_Pay_ExactAtCapSucceeds() public {
        _setCap(payeeA, 3_000 * USDC);
        _payAs(employer, payeeA, 3_000 * USDC);

        (, euint64 spent, euint64 lastPaid,,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(decrypt(spent, address(treasury), payeeAPk), 3_000 * USDC);
        assertEq(decrypt(lastPaid, address(treasury), payeeAPk), 3_000 * USDC);
        assertEq(_balanceOf(payeeA, payeeAPk), 3_000 * USDC);
    }

    function test_05_Pay_OverCapSilentlyMovesZero() public {
        _setCap(payeeA, 1_000 * USDC);

        // Attempt 1,500 cUSDC payout (> 1,000 cap): must NOT revert, must silently transfer 0
        _payAs(employer, payeeA, 1_500 * USDC);

        (, euint64 spent, euint64 lastPaid,,, uint32 count,) = treasury.getPayeePolicy(payeeA);
        assertEq(count, 1); // Tx succeeded cleanly without leaking cap via revert
        assertEq(decrypt(spent, address(treasury), payeeAPk), 0);
        assertEq(decrypt(lastPaid, address(treasury), payeeAPk), 0);
        assertEq(_balanceOf(payeeA, payeeAPk), 0);
        assertEq(_balanceOf(employer, employerPk), 100_000 * USDC);
        assertEq(decrypt(treasury.getPeriodTotalHandle(1), address(treasury), employerPk), 0);
    }

    function test_06_Pay_CumulativeCapExhaustion() public {
        _setCap(payeeA, 1_000 * USDC);

        _payAs(employer, payeeA, 600 * USDC); // 60%
        _payAs(employer, payeeA, 400 * USDC); // 40% -> reaches 100%
        _payAs(employer, payeeA, 10 * USDC);  // 1% over -> silently moves 0

        (, euint64 spent, euint64 lastPaid,,, uint32 count,) = treasury.getPayeePolicy(payeeA);
        assertEq(count, 3);
        assertEq(decrypt(spent, address(treasury), payeeAPk), 1_000 * USDC);
        assertEq(decrypt(lastPaid, address(treasury), payeeAPk), 0);
        assertEq(_balanceOf(payeeA, payeeAPk), 1_000 * USDC);
    }

    // -------------------------------------------------------------------------
    // 2. Agent Authorization & Access Control Tests
    // -------------------------------------------------------------------------

    function test_07_Pay_AuthorizedAgentCanExecuteUnderAndOverCap() public {
        _setCap(payeeA, 2_000 * USDC);

        vm.prank(employer);
        treasury.setAgent(agent, true);
        assertTrue(treasury.authorizedAgents(agent));

        // Agent executes under-cap payout -> succeeds
        _payAs(agent, payeeA, 1_200 * USDC);
        assertEq(_balanceOf(payeeA, payeeAPk), 1_200 * USDC);

        // Agent attempts over-cap payout (900 > remaining 800) -> silently moves 0
        _payAs(agent, payeeA, 900 * USDC);
        assertEq(_balanceOf(payeeA, payeeAPk), 1_200 * USDC);

        (, euint64 spent, euint64 lastPaid,,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(decrypt(spent, address(treasury), employerPk), 1_200 * USDC);
        assertEq(decrypt(lastPaid, address(treasury), employerPk), 0);
    }

    function test_08_Pay_UnauthorizedCallerReverts() public {
        _setCap(payeeA, 2_000 * USDC);
        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(500 * USDC, address(treasury), stranger);

        vm.prank(stranger);
        vm.expectRevert(PayrollTreasury.UnauthorizedCaller.selector);
        treasury.pay(payeeA, encAmt, proof);
    }

    function test_09_Pay_RevokedAgentReverts() public {
        _setCap(payeeA, 2_000 * USDC);

        vm.startPrank(employer);
        treasury.setAgent(agent, true);
        treasury.revokeAgent(agent);
        vm.stopPrank();

        assertFalse(treasury.authorizedAgents(agent));

        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(500 * USDC, address(treasury), agent);
        vm.prank(agent);
        vm.expectRevert(PayrollTreasury.UnauthorizedCaller.selector);
        treasury.pay(payeeA, encAmt, proof);
    }

    // -------------------------------------------------------------------------
    // 3. Confidentiality & ACL Isolation / Auditor Disclosure Tests
    // -------------------------------------------------------------------------

    function test_10_ACL_CrossPayeeDecryptionDenied() public {
        _setCap(payeeA, 4_000 * USDC);
        _setCap(payeeB, 2_000 * USDC);
        _payAs(employer, payeeA, 1_500 * USDC);

        (euint64 capA, euint64 spentA, euint64 lastPaidA,,,,) = treasury.getPayeePolicy(payeeA);

        // Payee B MUST NOT be able to decrypt Payee A's cap, spent, or lastPaid
        vm.expectRevert();
        this.externalDecrypt(capA, payeeBPk);

        vm.expectRevert();
        this.externalDecrypt(spentA, payeeBPk);

        vm.expectRevert();
        this.externalDecrypt(lastPaidA, payeeBPk);
    }

    function test_11_ACL_UnauthorizedAuditorDecryptionDenied() public {
        _setCap(payeeA, 4_000 * USDC);
        _payAs(employer, payeeA, 1_000 * USDC);

        (euint64 capA, euint64 spentA,,,,,) = treasury.getPayeePolicy(payeeA);

        vm.expectRevert();
        this.externalDecrypt(capA, auditorPk);

        vm.expectRevert();
        this.externalDecrypt(spentA, auditorPk);
    }

    function test_12_ACL_AuditorSelectiveDisclosure_OnlyGrantedPayee() public {
        _setCap(payeeA, 4_000 * USDC);
        _setCap(payeeB, 3_000 * USDC);
        _payAs(employer, payeeA, 1_000 * USDC);
        _payAs(employer, payeeB, 500 * USDC);

        // Grant auditor access ONLY to Payee A
        vm.prank(employer);
        treasury.grantAuditorAccess(payeeA, auditor);
        assertTrue(treasury.isAuditorForPayee(payeeA, auditor));
        assertFalse(treasury.isAuditorForPayee(payeeB, auditor));

        (euint64 capA, euint64 spentA, euint64 lastPaidA,,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(decrypt(capA, address(treasury), auditorPk), 4_000 * USDC);
        assertEq(decrypt(spentA, address(treasury), auditorPk), 1_000 * USDC);
        assertEq(decrypt(lastPaidA, address(treasury), auditorPk), 1_000 * USDC);

        // Subsequent payout to Payee A automatically grants auditor ACL on new handles
        _payAs(employer, payeeA, 750 * USDC);
        (, euint64 newSpentA, euint64 newLastPaidA,,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(decrypt(newSpentA, address(treasury), auditorPk), 1_750 * USDC);
        assertEq(decrypt(newLastPaidA, address(treasury), auditorPk), 750 * USDC);

        // Auditor is STILL denied on Payee B
        (euint64 capB, euint64 spentB,,,,,) = treasury.getPayeePolicy(payeeB);
        vm.expectRevert();
        this.externalDecrypt(capB, auditorPk);
        vm.expectRevert();
        this.externalDecrypt(spentB, auditorPk);
    }

    function test_13_ACL_RevokeAuditorStopsFutureHandles() public {
        _setCap(payeeA, 5_000 * USDC);
        _payAs(employer, payeeA, 1_000 * USDC);

        vm.prank(employer);
        treasury.grantAuditorAccess(payeeA, auditor);

        (, euint64 spentBefore,,,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(decrypt(spentBefore, address(treasury), auditorPk), 1_000 * USDC);

        // Revoke auditor and execute another payout -> auditor cannot decrypt new handles
        vm.prank(employer);
        treasury.revokeAuditorAccess(payeeA, auditor);
        assertFalse(treasury.isAuditorForPayee(payeeA, auditor));

        _payAs(employer, payeeA, 500 * USDC);
        (, euint64 spentAfter, euint64 lastPaidAfter,,,,) = treasury.getPayeePolicy(payeeA);

        vm.expectRevert();
        this.externalDecrypt(spentAfter, auditorPk);

        vm.expectRevert();
        this.externalDecrypt(lastPaidAfter, auditorPk);
    }

    // -------------------------------------------------------------------------
    // 4. Batch Pay Tests
    // -------------------------------------------------------------------------

    function test_14_BatchPay_MixedUnderCapAndOverCapInSingleTx() public {
        _setCap(payeeA, 2_000 * USDC);
        _setCap(payeeB, 1_500 * USDC);
        _setCap(payeeC, 1_000 * USDC);

        TypedValue[] memory vals = new TypedValue[](3);
        vals[0] = tvUint64(1_200 * USDC); // under cap -> paid
        vals[1] = tvUint64(1_500 * USDC); // exact cap -> paid
        vals[2] = tvUint64(1_800 * USDC); // over cap  -> silently 0

        EncryptedInput memory enc = encryptValues(vals, address(treasury), employer);

        address[] memory payees = new address[](3);
        payees[0] = payeeA;
        payees[1] = payeeB;
        payees[2] = payeeC;

        externalEuint64[] memory amounts = new externalEuint64[](3);
        amounts[0] = enc.externalEuint64At(0);
        amounts[1] = enc.externalEuint64At(1);
        amounts[2] = enc.externalEuint64At(2);

        vm.prank(employer);
        treasury.batchPay(payees, amounts, enc.inputProof());

        assertEq(_balanceOf(payeeA, payeeAPk), 1_200 * USDC);
        assertEq(_balanceOf(payeeB, payeeBPk), 1_500 * USDC);
        assertEq(_balanceOf(payeeC, payeeCPk), 0);
        assertEq(decrypt(treasury.getPeriodTotalHandle(1), address(treasury), employerPk), 2_700 * USDC);
    }

    function test_15_BatchPay_RevertsOnEmptyMismatchOrTooLarge() public {
        address[] memory emptyPayees = new address[](0);
        externalEuint64[] memory emptyAmounts = new externalEuint64[](0);

        vm.prank(employer);
        vm.expectRevert(PayrollTreasury.EmptyBatch.selector);
        treasury.batchPay(emptyPayees, emptyAmounts, hex"01");

        address[] memory onePayee = new address[](1);
        onePayee[0] = payeeA;
        vm.prank(employer);
        vm.expectRevert(PayrollTreasury.BatchLengthMismatch.selector);
        treasury.batchPay(onePayee, emptyAmounts, hex"01");

        address[] memory tooMany = new address[](11);
        externalEuint64[] memory tooManyAmts = new externalEuint64[](11);
        vm.prank(employer);
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.BatchTooLarge.selector, 11, 10));
        treasury.batchPay(tooMany, tooManyAmts, hex"01");
    }

    // -------------------------------------------------------------------------
    // 5. Proof Replay, Validation & Edge Case Tests
    // -------------------------------------------------------------------------

    function test_16_ProofReplayReverts() public {
        _setCap(payeeA, 5_000 * USDC);
        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(500 * USDC, address(treasury), employer);

        vm.prank(employer);
        treasury.pay(payeeA, encAmt, proof);

        bytes32 expectedHash = keccak256(abi.encode(employer, address(treasury), proof));
        vm.prank(employer);
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.ProofAlreadyUsed.selector, expectedHash));
        treasury.pay(payeeA, encAmt, proof);
    }

    function test_17_EmptyProofAndZeroAddressReverts() public {
        (externalEuint64 encCap, bytes memory proof) = encryptUint64(1_000 * USDC, address(treasury), employer);

        vm.prank(employer);
        vm.expectRevert(PayrollTreasury.ZeroAddress.selector);
        treasury.setPayeeCap(address(0), encCap, proof);

        vm.prank(employer);
        vm.expectRevert(PayrollTreasury.EmptyProof.selector);
        treasury.setPayeeCap(payeeA, encCap, "");
    }

    function test_18_InactivePayeeReverts() public {
        _setCap(payeeA, 2_000 * USDC);

        vm.prank(employer);
        treasury.setPayeeActive(payeeA, false);

        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(500 * USDC, address(treasury), employer);
        vm.prank(employer);
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.PayeeNotActive.selector, payeeA));
        treasury.pay(payeeA, encAmt, proof);
    }

    function test_19_PeriodRolloverResetsSpentLazily() public {
        _setCap(payeeA, 1_000 * USDC);

        // Exhaust cap in period 1
        _payAs(employer, payeeA, 1_000 * USDC);
        _payAs(employer, payeeA, 100 * USDC); // silently 0
        assertEq(_balanceOf(payeeA, payeeAPk), 1_000 * USDC);

        // Advance to period 2
        vm.warp(block.timestamp + PERIOD_DURATION);
        vm.prank(employer);
        treasury.advancePeriod();
        assertEq(treasury.currentPeriodId(), 2);

        // Payee A can spend full cap again in period 2
        _payAs(employer, payeeA, 800 * USDC);
        (, euint64 spentP2,, uint64 pid,,,) = treasury.getPayeePolicy(payeeA);
        assertEq(pid, 2);
        assertEq(decrypt(spentP2, address(treasury), payeeAPk), 800 * USDC);
        assertEq(_balanceOf(payeeA, payeeAPk), 1_800 * USDC);
        assertEq(decrypt(treasury.getPeriodTotalHandle(2), address(treasury), employerPk), 800 * USDC);
    }

    function test_20_UnderfundedEmployerSilentlyMovesZeroAndAccountingMatches() public {
        // Deploy a fresh treasury with an employer who only holds 500 cUSDC
        address poorEmployer = vm.addr(0x9001);
        PayrollTreasury poorTreasury = new PayrollTreasury(address(token), poorEmployer, PERIOD_DURATION);
        token.mint(poorEmployer, 500 * USDC);
        vm.prank(poorEmployer);
        token.setOperator(address(poorTreasury), type(uint48).max);

        (externalEuint64 encCap, bytes memory capProof) = encryptUint64(5_000 * USDC, address(poorTreasury), poorEmployer);
        vm.prank(poorEmployer);
        poorTreasury.setPayeeCap(payeeA, encCap, capProof);

        // Try to pay 1,000 cUSDC (under cap, but exceeds employer's 500 cUSDC balance)
        (externalEuint64 encAmt, bytes memory payProof) = encryptUint64(1_000 * USDC, address(poorTreasury), poorEmployer);
        vm.prank(poorEmployer);
        poorTreasury.pay(payeeA, encAmt, payProof);

        // ERC-7984 silently transfers 0, and PayrollTreasury accounting matches (spent == 0)
        (, euint64 spent,,,,,) = poorTreasury.getPayeePolicy(payeeA);
        assertEq(decrypt(spent, address(poorTreasury), payeeAPk), 0);
        assertEq(_balanceOf(payeeA, payeeAPk), 0);
    }

    // -------------------------------------------------------------------------
    // 6. AI-Agent Payout Request Flow Tests
    // -------------------------------------------------------------------------

    function test_21_AgentPayoutRequest_UnderCapAndOverCap() public {
        _setCap(payeeA, 1_000 * USDC);
        vm.prank(employer);
        treasury.setAgent(agent, true);

        // Agent payee submits under-cap request (700 cUSDC)
        (externalEuint64 encReq1, bytes memory proof1) = encryptUint64(700 * USDC, address(treasury), payeeA);
        vm.prank(payeeA);
        uint256 reqId1 = treasury.submitPayoutRequest(encReq1, proof1);
        assertEq(reqId1, 0);

        vm.prank(agent);
        treasury.approvePayoutRequest(reqId1);
        assertEq(_balanceOf(payeeA, payeeAPk), 700 * USDC);

        // Re-approving same request reverts
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.RequestAlreadyProcessed.selector, reqId1));
        treasury.approvePayoutRequest(reqId1);

        // Agent payee submits over-cap request (500 > remaining 300) -> approved, silently moves 0
        (externalEuint64 encReq2, bytes memory proof2) = encryptUint64(500 * USDC, address(treasury), payeeA);
        vm.prank(payeeA);
        uint256 reqId2 = treasury.submitPayoutRequest(encReq2, proof2);

        vm.prank(agent);
        treasury.approvePayoutRequest(reqId2);
        assertEq(_balanceOf(payeeA, payeeAPk), 700 * USDC);
    }

    // -------------------------------------------------------------------------
    // 7. Aggregate Total Public Reveal (KMS Signature Verification) Tests
    // -------------------------------------------------------------------------

    function test_22_AggregateReveal_ValidKMSProofSucceeds() public {
        _setCap(payeeA, 5_000 * USDC);
        _setCap(payeeB, 5_000 * USDC);
        _payAs(employer, payeeA, 1_250 * USDC);
        _payAs(employer, payeeB, 2_750 * USDC);

        vm.prank(employer);
        treasury.requestAggregateReveal(1);
        assertTrue(treasury.isPeriodRevealRequested(1));

        euint64 totalHandle = treasury.getPeriodTotalHandle(1);
        (uint64 clearTotal, bytes memory decryptionProof) = decryptPublicWithSignatures(totalHandle);
        assertEq(clearTotal, 4_000 * USDC);

        // Anyone can submit the verified KMS proof to finalize on-chain
        vm.prank(stranger);
        treasury.finalizeAggregateReveal(1, clearTotal, decryptionProof);

        assertTrue(treasury.isPeriodTotalRevealed(1));
        assertEq(treasury.revealedPeriodTotals(1), 4_000 * USDC);
    }

    function test_23_AggregateReveal_TamperedCleartextReverts() public {
        _setCap(payeeA, 5_000 * USDC);
        _payAs(employer, payeeA, 1_000 * USDC);

        vm.prank(employer);
        treasury.requestAggregateReveal(1);

        euint64 totalHandle = treasury.getPeriodTotalHandle(1);
        (uint64 clearTotal, bytes memory decryptionProof) = decryptPublicWithSignatures(totalHandle);

        // Tampering with cleartextTotal must fail FHE.checkSignatures
        vm.expectRevert();
        treasury.finalizeAggregateReveal(1, clearTotal + 1, decryptionProof);
    }

    function test_24_AggregateReveal_RevertsBeforeRequestOrDoubleFinalize() public {
        _setCap(payeeA, 5_000 * USDC);
        _payAs(employer, payeeA, 1_000 * USDC);

        // Finalizing before request reverts
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.RevealNotRequested.selector, 1));
        treasury.finalizeAggregateReveal(1, 1_000 * USDC, hex"1234");

        // Request and finalize properly
        vm.prank(employer);
        treasury.requestAggregateReveal(1);

        euint64 totalHandle = treasury.getPeriodTotalHandle(1);
        (uint64 clearTotal, bytes memory decryptionProof) = decryptPublicWithSignatures(totalHandle);
        treasury.finalizeAggregateReveal(1, clearTotal, decryptionProof);

        // Second finalize reverts
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.PeriodAlreadyRevealed.selector, 1));
        treasury.finalizeAggregateReveal(1, clearTotal, decryptionProof);
    }


    function _assertPayeeAfterBatch(address payee, uint256 pk, uint64 expectedAmt) internal {
        assertEq(_balanceOf(payee, pk), expectedAmt);
        (, euint64 spent, euint64 lastPaid,,, uint32 count,) = treasury.getPayeePolicy(payee);
        assertEq(count, 1);
        assertEq(decrypt(spent, address(treasury), pk), expectedAmt);
        assertEq(decrypt(lastPaid, address(treasury), pk), expectedAmt);
    }

    function test_25_BatchPay_MaxBatchSize10_GasAndMixedCaps() public {
        address[] memory payees = new address[](10);
        TypedValue[] memory vals = new TypedValue[](10);
        uint64[] memory expected = new uint64[](10);
        uint64 expectedTotal = 0;

        for (uint256 i = 0; i < 10; ++i) {
            payees[i] = vm.addr(0xD000 + i + 1);
            uint64 capAmt = uint64((i + 1) * 1_000) * USDC;
            _setCap(payees[i], capAmt);

            // Even indices: under-cap (50% of cap); Odd indices: over-cap (cap + 500 cUSDC -> silently 0)
            if (i % 2 == 0) {
                uint64 payAmt = capAmt / 2;
                vals[i] = tvUint64(payAmt);
                expected[i] = payAmt;
                expectedTotal += payAmt;
            } else {
                vals[i] = tvUint64(capAmt + 500 * USDC);
                expected[i] = 0;
            }
        }

        EncryptedInput memory enc = encryptValues(vals, address(treasury), employer);
        externalEuint64[] memory amounts = new externalEuint64[](10);
        for (uint256 i = 0; i < 10; ++i) {
            amounts[i] = enc.externalEuint64At(i);
        }

        uint256 gasBefore = gasleft();
        vm.prank(employer);
        treasury.batchPay(payees, amounts, enc.inputProof());
        emit log_named_uint("batchPay(10 payees) gas used", gasBefore - gasleft());

        for (uint256 i = 0; i < 10; ++i) {
            _assertPayeeAfterBatch(payees[i], 0xD000 + i + 1, expected[i]);
        }

        assertEq(decrypt(treasury.getPeriodTotalHandle(1), address(treasury), employerPk), expectedTotal);
    }

    // -------------------------------------------------------------------------
    // External wrapper so vm.expectRevert catches internal decrypt() reverts
    // -------------------------------------------------------------------------

    function externalDecrypt(euint64 handle, uint256 pk) external returns (uint64) {
        return decrypt(handle, address(treasury), pk);
    }

    // -------------------------------------------------------------------------
    // 26-29. Encrypted Income-Threshold Proofs (Landlord / Lender Attestation)
    // -------------------------------------------------------------------------

    function test_26_IncomeThresholdProof_PassesAndRespectsACL() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 4_200 * USDC);

        // PayeeA proves lifetime earnings >= $3,000 to auditor (landlord) without revealing $4,200
        vm.prank(payeeA);
        uint256 proofId = treasury.proveIncomeAbove(3_000 * USDC, auditor);
        assertEq(proofId, 0);
        assertEq(treasury.nextIncomeProofId(), 1);

        (
            address pPayee,
            address pVerifier,
            uint64 pThreshold,
            ebool pResult,
            ,
            bool pRevealReq,
            bool pVerified,
            bool pAttested
        ) = treasury.getIncomeProof(proofId);

        assertEq(pPayee, payeeA);
        assertEq(pVerifier, auditor);
        assertEq(pThreshold, 3_000 * USDC);
        assertFalse(pRevealReq);
        assertFalse(pVerified);
        assertFalse(pAttested);

        // Both payeeA and granted verifier (auditor) can decrypt the boolean result (true)
        assertTrue(decrypt(pResult, address(treasury), payeeAPk));
        assertTrue(decrypt(pResult, address(treasury), auditorPk));

        // Stranger CANNOT decrypt the proof boolean
        vm.expectRevert();
        this.externalDecryptBool(pResult, strangerPk);

        // Auditor still CANNOT decrypt payeeA's exact lifetime salary unless separately granted auditor access
        euint64 lifetimeHandle = treasury.getLifetimeEarned(payeeA);
        assertEq(decrypt(lifetimeHandle, address(treasury), payeeAPk), 4_200 * USDC);
        vm.expectRevert();
        this.externalDecrypt(lifetimeHandle, auditorPk);
    }

    function test_27_IncomeThresholdProof_FailsBelowThresholdWithoutLeakingSalary() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 2_500 * USDC);

        vm.prank(payeeA);
        uint256 proofId = treasury.proveIncomeAbove(3_000 * USDC, auditor);

        (, , , ebool pResult, , , ,) = treasury.getIncomeProof(proofId);
        assertFalse(decrypt(pResult, address(treasury), payeeAPk));
        assertFalse(decrypt(pResult, address(treasury), auditorPk));
    }

    function test_28_IncomeThresholdProof_PublicKMSReveal_ValidAndTampered() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 5_000 * USDC);

        vm.prank(payeeA);
        uint256 proofId = treasury.proveIncomeAbove(4_000 * USDC, address(0));

        vm.prank(payeeA);
        treasury.requestIncomeProofReveal(proofId);

        (, , , ebool pResult, , bool revealReq, ,) = treasury.getIncomeProof(proofId);
        assertTrue(revealReq);

        (bool clearPassed, bytes memory decryptionProof) = decryptPublicWithSignatures(pResult);
        assertTrue(clearPassed);

        // Tampered cleartext boolean must revert
        vm.expectRevert();
        treasury.finalizeIncomeProofReveal(proofId, false, decryptionProof);

        // Valid KMS proof finalizes on-chain attestation
        vm.prank(stranger);
        treasury.finalizeIncomeProofReveal(proofId, clearPassed, decryptionProof);

        (, , , , , , bool verified, bool attestedPassed) = treasury.getIncomeProof(proofId);
        assertTrue(verified);
        assertTrue(attestedPassed);
    }

    function test_29_IncomeThresholdProof_UnauthorizedRevealOrDoubleVerifyReverts() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 3_500 * USDC);

        vm.prank(payeeA);
        uint256 proofId = treasury.proveIncomeAbove(3_000 * USDC, auditor);

        // Non-payee cannot request public reveal
        vm.prank(stranger);
        vm.expectRevert(PayrollTreasury.UnauthorizedCaller.selector);
        treasury.requestIncomeProofReveal(proofId);

        // Finalize before reveal request reverts
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.IncomeProofRevealNotRequested.selector, proofId));
        treasury.finalizeIncomeProofReveal(proofId, true, hex"1234");

        vm.prank(payeeA);
        treasury.requestIncomeProofReveal(proofId);

        (, , , ebool pResult, , , ,) = treasury.getIncomeProof(proofId);
        (bool clearPassed, bytes memory decryptionProof) = decryptPublicWithSignatures(pResult);
        treasury.finalizeIncomeProofReveal(proofId, clearPassed, decryptionProof);

        // Double verify reverts
        vm.expectRevert(abi.encodeWithSelector(PayrollTreasury.IncomeProofAlreadyVerified.selector, proofId));
        treasury.finalizeIncomeProofReveal(proofId, clearPassed, decryptionProof);
    }

    // -------------------------------------------------------------------------
    // 30-31. Unshielding Confidential cUSDC Back to Plain USDCMock
    // -------------------------------------------------------------------------

    function test_30_UnshieldSalary_FullERC7984ToUSDCMockLoop() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 3_000 * USDC);

        assertEq(token.mockUsdc().balanceOf(payeeA), 0);
        assertEq(_balanceOf(payeeA, payeeAPk), 3_000 * USDC);

        // PayeeA authorizes PayrollTreasury as ERC-7984 operator to initiate unshield
        vm.prank(payeeA);
        token.setOperator(address(treasury), uint48(block.timestamp + 1 days));

        (externalEuint64 encUnwrap, bytes memory unwrapProof) = encryptUint64(1_250 * USDC, address(treasury), payeeA);
        vm.prank(payeeA);
        bytes32 unwrapReqId = treasury.unshieldSalary(encUnwrap, unwrapProof, payeeA);

        // Shielded cUSDC balance decreases immediately; plain USDCMock released on finalizeUnshield
        assertEq(_balanceOf(payeeA, payeeAPk), 1_750 * USDC);

        euint64 unwrapHandle = token.unwrapAmount(unwrapReqId);
        (uint64 clearUnwrap, bytes memory decryptionProof) = decryptPublicWithSignatures(unwrapHandle);
        assertEq(clearUnwrap, 1_250 * USDC);

        vm.prank(stranger);
        treasury.finalizeUnshield(unwrapReqId, clearUnwrap, decryptionProof);

        assertEq(token.mockUsdc().balanceOf(payeeA), 1_250 * USDC);
    }

    function test_31_UnshieldSalary_TamperedKMSProofReverts() public {
        _setCap(payeeA, 10_000 * USDC);
        _payAs(employer, payeeA, 2_000 * USDC);

        vm.prank(payeeA);
        token.setOperator(address(treasury), uint48(block.timestamp + 1 days));

        (externalEuint64 encUnwrap, bytes memory unwrapProof) = encryptUint64(500 * USDC, address(treasury), payeeA);
        vm.prank(payeeA);
        bytes32 unwrapReqId = treasury.unshieldSalary(encUnwrap, unwrapProof, payeeA);

        euint64 unwrapHandle = token.unwrapAmount(unwrapReqId);
        (uint64 clearUnwrap, bytes memory decryptionProof) = decryptPublicWithSignatures(unwrapHandle);

        vm.expectRevert();
        treasury.finalizeUnshield(unwrapReqId, clearUnwrap + 1, decryptionProof);
    }

    function externalDecryptBool(ebool handle, uint256 pk) external returns (bool) {
        return decrypt(handle, address(treasury), pk);
    }
}
