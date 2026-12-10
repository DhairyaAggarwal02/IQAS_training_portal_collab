// Summary screens need workflow state, not every uploaded-document/payment
// history. A course or profile request opts into the complete review records.
const person = { id: true, firstName: true, lastName: true };
const courseSummary = { id: true, title: true, pathway: true, applicationType: true, status: true, scheduleType: true, startTime: true, endTime: true, timezone: true, certificateApprovedAt: true };
const certificate = { id: true, certificateNumber: true, type: true, status: true, printSnapshot: true, revision: true, issuedAt: true };

module.exports = (courseId, accountId) => {
  const detailed = Boolean(courseId || accountId);
  return {
    where: { id: accountId },
    include: {
      applications: {
        include: {
          reviewedBy: { select: person },
          enrollments: {
            where: { courseId },
            include: {
              retestEnrollments: { select: { id: true, courseId: true } },
              certificate: { select: certificate },
              feedbackSubmission: { select: { id: true, submittedAt: true } },
              course: detailed ? true : { select: courseSummary },
              ...(detailed && {
                confirmedBy: { select: person },
                assignedBy: { select: { ...person, role: true } },
                previousEnrollment: { select: { id: true, courseId: true, attemptNumber: true } },
              }),
            },
          },
        },
      },
      preRegistrations: detailed ? {
        where: { courseId },
        include: {
          paymentSubmissions: { orderBy: { createdAt: 'desc' } },
          course: true,
          reviewedBy: { select: person },
          paymentReviewedBy: { select: person },
        },
        orderBy: { createdAt: 'desc' },
      } : {
        select: { id: true, courseId: true, accountId: true, status: true, paymentStatus: true, createdAt: true, course: { select: courseSummary } },
      },
      profileChange: true,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  };
};
