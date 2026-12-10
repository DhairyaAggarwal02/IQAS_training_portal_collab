import { useState } from "react";
import useQueryState from "../../hooks/useQueryState";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  CreditCard,
  Edit2,
  FileCheck2,
  LayoutDashboard,
  MessageSquare,
  RotateCcw,
  SkipForward,
  UsersRound,
} from "lucide-react";
import api from "../../api/axios";
import Modal from "../../components/ui/Modal";
import NotificationCountBadge from "../../components/ui/NotificationCountBadge";
import useActionDialog from "../../components/ui/useActionDialog";
import AssessorParticipantWorkflow from "./AssessorParticipantWorkflow";
import { formatAssessorCourseDate } from "../../utils/assessorCourse";

const SECTIONS = [
  ["OVERVIEW", "Overview", LayoutDashboard],
  ["PRE_REGISTRATIONS", "Pre-registration", ClipboardCheck],
  ["PAYMENTS", "Payments", CreditCard],
  ["REGISTERED", "Participants", UsersRound],
  ["RESULTS", "Results", FileCheck2],
  ["RETESTS", "Retests", RotateCcw],
  ["FEEDBACK", "Feedback", MessageSquare],
  ["CERTIFICATES", "Certificates", Award],
];

const responseAnswerText = (value) =>
  Array.isArray(value)
    ? value.join(", ")
    : value && typeof value === "object"
      ? JSON.stringify(value)
      : String(value ?? "—");

export default function AssessorCourseWorkspace({
  course,
  accounts,
  courses,
  human,
  typeLabel,
  onBack,
  onEdit,
  setProfileModal,
  load,
  toast,
  initialSection = "OVERVIEW",
}) {
  const queryState = useQueryState();
  const [section, setSection] = queryState("section", initialSection);
  const [feedbackResponse, setFeedbackResponse] = useState(null);
  const [feedbackStatus, setFeedbackStatus] = useState("PENDING");
  const { requestAction, actionDialog } = useActionDialog();
  const preRegistrations = accounts
    .flatMap((account) => account.preRegistrations || [])
    .filter((item) => item.courseId === course.id);
  const enrollments = accounts
    .flatMap((account) =>
      (account.applications || []).flatMap((application) =>
        (application.enrollments || []).map((item) => ({ ...item, account })),
      ),
    )
    .filter((item) => item.courseId === course.id);
  const pendingPayments = preRegistrations.filter(
    (item) => item.paymentStatus === "PENDING",
  ).length;
  const unresolved =
    course.scheduleState === "COMPLETED"
      ? enrollments.filter(
          (item) => !["PROMOTED", "FAILED"].includes(item.status),
        ).length
      : 0;
  const feedbackResolved = enrollments.filter(
    (item) => item.feedbackSubmission || item.feedbackRequired === false,
  ).length;
  const eligibilityPending = preRegistrations.filter((item) =>
    ["SUBMITTED", "CHANGES_REQUESTED"].includes(item.status),
  ).length;
  const resultEnrollments = enrollments.filter((item) =>
    ["PROMOTED", "FAILED"].includes(item.status),
  );
  const retestedEnrollmentIds = new Set(
    enrollments.map((item) => item.previousEnrollmentId).filter(Boolean),
  );
  const retestsPending = enrollments.filter(
    (item) =>
      item.workflow?.retestPending ??
      (item.status === "FAILED" && !retestedEnrollmentIds.has(item.id)),
  ).length;
  const feedbackPending = resultEnrollments.filter(
    (item) => item.feedbackRequired !== false && !item.feedbackSubmission,
  ).length;
  const feedbackCompleted = resultEnrollments.filter(
    (item) => item.feedbackSubmission,
  );
  const feedbackWaived = resultEnrollments.filter(
    (item) => item.feedbackRequired === false && !item.feedbackSubmission,
  );
  const feedbackIncomplete = resultEnrollments.filter(
    (item) => item.feedbackRequired !== false && !item.feedbackSubmission,
  );
  const visibleFeedback =
    feedbackStatus === "COMPLETED"
      ? feedbackCompleted
      : feedbackStatus === "WAIVED"
        ? feedbackWaived
        : feedbackIncomplete;
  const certificatesPending = resultEnrollments.filter(
    (item) =>
      item.workflow?.certificatePending ??
      ((item.feedbackRequired === false || item.feedbackSubmission) &&
        !item.certificate),
  ).length;
  const hasNextActions =
    eligibilityPending > 0 ||
    pendingPayments > 0 ||
    unresolved > 0 ||
    retestsPending > 0 ||
    feedbackPending > 0 ||
    certificatesPending > 0;

  const updateFeedbackRequirement = async (enrollment, required) => {
    const response = required
      ? await requestAction({
          title: "Require feedback again",
          message: `Restore the feedback requirement for ${enrollment.account.firstName} ${enrollment.account.lastName}?`,
          confirmLabel: "Require feedback",
        })
      : await requestAction({
          title: "Waive feedback requirement",
          message:
            "The participant will become eligible for certificate preparation without submitting feedback.",
          fields: [
            {
              name: "reason",
              label: "Waiver reason",
              type: "textarea",
              required: true,
            },
          ],
          confirmLabel: "Waive feedback",
        });
    if (!response) return;
    try {
      await api.patch(
        `/assessor-programme/admin/enrollments/${enrollment.id}/feedback-requirement`,
        { required, reason: response.reason || "" },
      );
      toast.success(
        required
          ? "Feedback requirement restored."
          : "Feedback requirement waived.",
      );
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Feedback requirement could not be updated.",
      );
    }
  };
  const viewFeedbackResponse = async (enrollment) => {
    try {
      const response = await api.get(`/feedback/assessor-courses/${course.id}`);
      const participant = response.data.data.participants.find(
        (item) => item.enrollmentId === enrollment.id,
      );
      setFeedbackResponse({
        participant,
        questions: response.data.data.questions,
      });
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Feedback response could not be loaded.",
      );
    }
  };

  const workflow = (stage) => (
    <AssessorParticipantWorkflow
      key={`${course.id}-${section}`}
      mode="course"
      initialStage={stage}
      fixedStage={stage}
      pathway={course.pathway}
      courseId={course.id}
      accounts={accounts}
      courses={courses}
      search=""
      typeFilter="ALL"
      human={human}
      typeLabel={typeLabel}
      setProfileModal={setProfileModal}
      load={load}
      toast={toast}
    />
  );

  return (
    <div className="assessor-course-workspace">
      {actionDialog}
      <button className="assessor-back-link" type="button" onClick={onBack}>
        <ArrowLeft size={16} /> Back to courses
      </button>
      <div className="assessor-course-workspace-header">
        <div>
          <div className="assessor-workspace-badges">
            <span>
              {course.pathway === "INDUCTION"
                ? "Induction"
                : "Assessor Training"}
            </span>
            <span>{human(course.scheduleState)}</span>
          </div>
          <h2>{course.title}</h2>
          <p>
            {typeLabel(course.applicationType)} ·{" "}
            {course.scheduleType === "TO_BE_ANNOUNCED"
              ? "Schedule to be announced"
              : formatAssessorCourseDate(course)}
          </p>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => onEdit(course)}
        >
          <Edit2 size={16} /> Edit course
        </button>
      </div>

      <nav
        className="assessor-course-nav"
        aria-label="Course workspace sections"
      >
        {SECTIONS.map(([value, label, Icon]) => {
          const attention =
            value === "PRE_REGISTRATIONS"
              ? eligibilityPending
              : value === "PAYMENTS"
                ? pendingPayments
                : value === "RESULTS"
                  ? unresolved
                  : value === "RETESTS"
                    ? retestsPending
                    : value === "FEEDBACK"
                      ? feedbackPending
                      : value === "CERTIFICATES"
                        ? certificatesPending
                        : 0;
          return (
            <button
              type="button"
              key={value}
              className={section === value ? "active" : ""}
              onClick={() => setSection(value)}
              aria-current={section === value ? "page" : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              <NotificationCountBadge count={attention} />
            </button>
          );
        })}
      </nav>

      {section === "OVERVIEW" && (
        <>
          <section className="assessor-content-panel assessor-delivery-panel">
            <div className="assessor-content-heading">
              <div>
                <h3>Course details</h3>
                <p>Schedule, access, and delivery information in one place.</p>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => onEdit(course)}
              >
                <Edit2 size={15} /> Edit course details
              </button>
            </div>
            <dl>
              <div>
                <dt>Registration</dt>
                <dd>{human(course.registrationStatus)}</dd>
              </div>
              <div>
                <dt>Schedule</dt>
                <dd>
                  {course.scheduleType === "TO_BE_ANNOUNCED"
                    ? "To be announced"
                    : formatAssessorCourseDate(course)}
                </dd>
              </div>
              <div>
                <dt>Mode</dt>
                <dd>{human(course.mode)}</dd>
              </div>
              <div>
                <dt>Venue</dt>
                <dd>{course.location || "Not provided"}</dd>
              </div>
              <div>
                <dt>Meeting link</dt>
                <dd>
                  {course.meetingLink ? (
                    <a
                      href={course.meetingLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open meeting link
                    </a>
                  ) : (
                    "Not provided"
                  )}
                </dd>
              </div>
              <div>
                <dt>Assigned trainer</dt>
                <dd>
                  {course.trainer
                    ? `${course.trainer.firstName} ${course.trainer.lastName}`
                    : "Not assigned"}
                </dd>
              </div>
              <div>
                <dt>Certificate details</dt>
                <dd>
                  {course.certificateApprovedAt
                    ? "Confirmed"
                    : "Confirmation required"}
                </dd>
              </div>
            </dl>
          </section>
          {hasNextActions && (
            <section className="assessor-content-panel assessor-course-next-actions">
              <div>
                <h3>Next actions</h3>
                <p>Only work that currently requires attention is shown.</p>
              </div>
              <div>
                {eligibilityPending > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setSection("PRE_REGISTRATIONS")}
                  >
                    Review {eligibilityPending} pre-registration
                    {eligibilityPending === 1 ? "" : "s"}
                  </button>
                )}
                {pendingPayments > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setSection("PAYMENTS")}
                  >
                    Review {pendingPayments} payment
                    {pendingPayments === 1 ? "" : "s"}
                  </button>
                )}
                {unresolved > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setSection("RESULTS")}
                  >
                    Record {unresolved} outcome{unresolved === 1 ? "" : "s"}
                  </button>
                )}
                {retestsPending > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setSection("RETESTS")}
                  >
                    Assign {retestsPending} retest
                    {retestsPending === 1 ? "" : "s"}
                  </button>
                )}
                {feedbackPending > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setSection("FEEDBACK")}
                  >
                    Follow up on {feedbackPending} feedback response
                    {feedbackPending === 1 ? "" : "s"}
                  </button>
                )}
                {certificatesPending > 0 && (
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    onClick={() => setSection("CERTIFICATES")}
                  >
                    Prepare {certificatesPending} certificate
                    {certificatesPending === 1 ? "" : "s"}
                  </button>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {[
        "PRE_REGISTRATIONS",
        "PAYMENTS",
        "REGISTERED",
        "RESULTS",
        "RETESTS",
        "CERTIFICATES",
      ].includes(section) && (
        <section className="assessor-content-panel assessor-course-section">
          <div className="assessor-content-heading">
            <div>
              <h3>{SECTIONS.find(([value]) => value === section)?.[1]}</h3>
              <p>
                {section === "CERTIFICATES"
                  ? "Confirm print details, generate unsigned files, apply DSC externally, upload signed files, and issue eligible certificates."
                  : section === "RESULTS"
                    ? "Record only the confirmed pass or fail outcome. Examination marks are not stored."
                    : `Manage this course’s ${SECTIONS.find(([value]) => value === section)?.[1].toLowerCase()} records.`}
              </p>
            </div>
          </div>
          {workflow(section)}
        </section>
      )}

      {section === "FEEDBACK" && (
        <section className="assessor-content-panel">
          <div className="assessor-content-heading">
            <div>
              <h3>Feedback</h3>
              <p>
                Feedback becomes available after a result is recorded. Complete
                or waive it before certificate preparation.
              </p>
            </div>
            <div className="assessor-workflow-actions">
              <span>
                {feedbackResolved}/{resultEnrollments.length} resolved
              </span>
              <a
                className="btn btn-secondary btn-sm"
                href={`/api/feedback/assessor-courses/${course.id}/export`}
              >
                Export CSV
              </a>
            </div>
          </div>
          {resultEnrollments.length ? (
            <>
              <div
                className="feedback-status-navigation compact"
                aria-label="Feedback submission status"
              >
                {[
                  ["PENDING", "Pending", feedbackIncomplete, Clock3],
                  ["COMPLETED", "Completed", feedbackCompleted, CheckCircle2],
                  ["WAIVED", "Waived", feedbackWaived, SkipForward],
                ].map(([value, label, items, Icon]) => (
                  <button
                    type="button"
                    key={value}
                    className={feedbackStatus === value ? "active" : ""}
                    onClick={() => setFeedbackStatus(value)}
                  >
                    <span>
                      <Icon size={18} />
                    </span>
                    <strong>{label}</strong>
                    <small>
                      {items.length} participant{items.length === 1 ? "" : "s"}
                    </small>
                  </button>
                ))}
              </div>
              <div className="table-wrap assessor-table">
                <table>
                  <thead>
                    <tr>
                      <th>Participant</th>
                      <th>Outcome</th>
                      <th>Feedback</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFeedback.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>
                            {item.account.firstName} {item.account.lastName}
                          </strong>
                          <div className="text-muted">{item.account.email}</div>
                        </td>
                        <td>
                          {item.status === "PROMOTED"
                            ? "Passed"
                            : "Retest required"}
                        </td>
                        <td>
                          <span
                            className={`assessor-state-pill ${item.feedbackSubmission || item.feedbackRequired === false ? "approved" : "attention"}`}
                          >
                            {item.feedbackRequired === false
                              ? "Waived"
                              : item.feedbackSubmission
                                ? "Completed"
                                : "Pending"}
                          </span>
                          {item.feedbackWaiverReason && (
                            <div className="text-muted">
                              {item.feedbackWaiverReason}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="assessor-workflow-actions">
                            {item.feedbackSubmission && (
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() => viewFeedbackResponse(item)}
                              >
                                View response
                              </button>
                            )}
                            {!item.feedbackSubmission && (
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() =>
                                  updateFeedbackRequirement(
                                    item,
                                    item.feedbackRequired === false,
                                  )
                                }
                              >
                                {item.feedbackRequired === false
                                  ? "Require feedback"
                                  : "Waive feedback"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!visibleFeedback.length && (
                <div className="assessor-empty">
                  <CheckCircle2 size={28} />
                  <h3>No {feedbackStatus.toLowerCase()} feedback</h3>
                  <p>There are no participants in this feedback stage.</p>
                </div>
              )}
            </>
          ) : (
            <div className="assessor-empty">
              <MessageSquare size={28} />
              <h3>No results recorded</h3>
              <p>
                Participants appear here after their course result is confirmed.
              </p>
            </div>
          )}
        </section>
      )}
      <Modal
        open={Boolean(feedbackResponse)}
        onClose={() => setFeedbackResponse(null)}
        title={
          feedbackResponse?.participant
            ? `${feedbackResponse.participant.name} — Feedback response`
            : "Feedback response"
        }
        size="xl"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {feedbackResponse?.participant && (
          <>
            <div className="modal-body feedback-response-modal">
              <div className="feedback-response-person">
                <div>
                  <span>Participant</span>
                  <strong>{feedbackResponse.participant.name}</strong>
                  <small>{feedbackResponse.participant.email}</small>
                </div>
              </div>
              <div className="feedback-response-answers">
                {feedbackResponse.questions.map((question, index) => {
                  const answer = feedbackResponse.participant.answers.find(
                    (item) => item.questionId === question.id,
                  );
                  return (
                    <article key={question.id}>
                      <span>Question {index + 1}</span>
                      <h4>{question.prompt}</h4>
                      <p>
                        {answer
                          ? responseAnswerText(answer.value)
                          : "No answer provided"}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => setFeedbackResponse(null)}
              >
                Close response
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
