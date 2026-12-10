const test = require('node:test');
const assert = require('node:assert/strict');
const { enrollmentWorkflow } = require('../src/utils/assessorWorkflow');

const course = { status: 'COMPLETED', pathway: 'ASSESSOR_TRAINING', certificateApprovedAt: '2026-09-01T00:00:00Z' };
const account = { certificateName: 'Test Participant' };
const enrollment = { status: 'PROMOTED', feedbackRequired: false };
const certificate = { status: 'GENERATED', printSnapshot: { approvedAt: course.certificateApprovedAt, recipientName: account.certificateName } };

test('certificate work remains pending through generation, signature, and issue', () => {
  for (const [status, stage] of [['GENERATED', 'SIGNATURE_REQUIRED'], ['SIGNED_UPLOADED', 'ISSUE'], ['ISSUED', 'COMPLETE']]) {
    const result = enrollmentWorkflow({ ...enrollment, certificate: { ...certificate, status } }, course, account);
    assert.equal(result.certificateStage, stage);
    assert.equal(result.certificatePending, status !== 'ISSUED');
  }
});
test('feedback restored after preparation blocks the certificate queue', () => {
  const result = enrollmentWorkflow({ ...enrollment, feedbackRequired: true, certificate }, course, account);
  assert.equal(result.certificateStage, 'FEEDBACK_REQUIRED');
  assert.equal(result.certificatePending, false);
  assert.equal(result.feedbackPending, true);
});
test('name corrections require a new certificate revision', () => {
  assert.equal(enrollmentWorkflow({ ...enrollment, certificate }, course, { certificateName: 'Corrected Name' }).certificateStage, 'REISSUE_REQUIRED');
});
test('a retest in a different course resolves the original retest queue', () => {
  assert.equal(enrollmentWorkflow({ status: 'FAILED', retestEnrollments: [{ id: 2, courseId: 99 }] }, course, account).retestPending, false);
  assert.equal(enrollmentWorkflow({ status: 'FAILED' }, course, account).retestPending, true);
});
test('induction signed records finish without participant issuance', () => {
  assert.equal(enrollmentWorkflow({ ...enrollment, certificate: { ...certificate, status: 'SIGNED_UPLOADED' } }, { ...course, pathway: 'INDUCTION' }, account).certificateStage, 'COMPLETE');
});
