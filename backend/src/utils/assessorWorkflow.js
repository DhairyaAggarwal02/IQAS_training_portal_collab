const finalResult = enrollment => ["PROMOTED", "FAILED"].includes(enrollment.status);
const feedbackReady = enrollment => enrollment.feedbackRequired === false || Boolean(enrollment.feedbackSubmission);
const scheduleState = course => {
  if (["CANCELLED", "COMPLETED"].includes(course.status)) return course.status;
  if (course.scheduleType === "TO_BE_ANNOUNCED" || !course.startTime || !course.endTime) return "TO_BE_ANNOUNCED";
  if (new Date(course.startTime) > new Date()) return "UPCOMING";
  return new Date(course.endTime) >= new Date() ? "ONGOING" : "COMPLETED";
};
const certificateCurrent = (certificate, course, account) => Boolean(course.certificateApprovedAt)
  && new Date(certificate.printSnapshot?.approvedAt || 0).getTime() === new Date(course.certificateApprovedAt).getTime()
  && certificate.printSnapshot?.recipientName === account.certificateName;
const enrollmentWorkflow = (enrollment, course, account) => {
  const certificate = enrollment.certificate;
  const outdated = certificate ? !certificateCurrent(certificate, course, account) : false;
  const certificateStage = !finalResult(enrollment) ? "RESULT_REQUIRED"
    : !feedbackReady(enrollment) ? "FEEDBACK_REQUIRED"
    : !course.certificateApprovedAt ? "DETAILS_REQUIRED"
    : outdated ? "REISSUE_REQUIRED"
    : !certificate ? "GENERATE"
    : certificate.status === "GENERATED" ? "SIGNATURE_REQUIRED"
    : certificate.status === "SIGNED_UPLOADED" && course.pathway !== "INDUCTION" ? "ISSUE"
    : "COMPLETE";
  return {
    resultPending: scheduleState(course) === "COMPLETED" && !finalResult(enrollment),
    retestPending: enrollment.status === "FAILED" && !(enrollment.retestEnrollments || []).length,
    feedbackPending: finalResult(enrollment) && !feedbackReady(enrollment),
    certificatePending: finalResult(enrollment) && feedbackReady(enrollment) && certificateStage !== "COMPLETE",
    certificateStage,
    reissueRequired: outdated,
  };
};
module.exports = { finalResult, feedbackReady, scheduleState, certificateCurrent, enrollmentWorkflow };
