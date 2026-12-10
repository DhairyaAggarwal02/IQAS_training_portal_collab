import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  FileClock,
  Gift,
  RotateCcw,
  UserCog,
  UsersRound,
} from "lucide-react";
import api from "../../api/axios";
import Modal from "../../components/ui/Modal";
import NotificationCountBadge from "../../components/ui/NotificationCountBadge";
import useActionDialog from "../../components/ui/useActionDialog";
import CertificateUpload from "../../components/ui/CertificateUpload";
import PaymentHistory from "../../components/payment/PaymentHistory";
import ProfileChanges from "../../components/ui/ProfileChanges";
import useCertificateBatch from "../../hooks/useCertificateBatch";

const QUEUE_TABS = [
  ["ACCOUNTS", "Programme accounts", FileClock],
  ["PRE_REGISTRATIONS", "Registration reviews", ClipboardCheck],
  ["PAYMENTS", "Payment reviews", CreditCard],
  ["RESULTS", "Results", ClipboardCheck],
  ["PROFILE_CHANGES", "Profile changes", UserCog],
];

const COURSE_TABS = [
  ["PRE_REGISTRATIONS", "Registrations", ClipboardCheck],
  ["PAYMENTS", "Payments", CreditCard],
  ["REGISTERED", "Participants", UsersRound],
  ["RESULTS", "Results", ClipboardCheck],
  ["RETESTS", "Retests", RotateCcw],
  ["CERTIFICATES", "Certificates", Award],
];

const pathwayMatches = (value, pathway) =>
  pathway === "ALL" || value === pathway;

export default function AssessorParticipantWorkflow({
  mode = "queue",
  initialStage,
  fixedStage = null,
  allowedStages = null,
  pathway = "ALL",
  courseId = null,
  accounts,
  courses,
  search = "",
  typeFilter = "ALL",
  human,
  typeLabel,
  setProfileModal,
  load,
  toast,
}) {
  const baseTabs = mode === "course" ? COURSE_TABS : QUEUE_TABS;
  const tabs = allowedStages
    ? baseTabs.filter(([value]) => allowedStages.includes(value))
    : baseTabs;
  const firstStage =
    initialStage && tabs.some(([value]) => value === initialStage)
      ? initialStage
      : tabs[0][0];
  const [stage, setStage] = useState(firstStage);
  const [complimentary, setComplimentary] = useState(null);
  const [retest, setRetest] = useState(null);
  const [saving, setSaving] = useState(false);
  const [certificateSetup, setCertificateSetup] = useState(null);
  const [certificatePhase, setCertificatePhase] = useState("PREPARATION");
  const [reviewItem, setReviewItem] = useState(null);
  const { requestAction, actionDialog } = useActionDialog();
  const currentRole = (() => {
    try {
      return JSON.parse(localStorage.getItem("iqas_user") || "null")?.role;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    const requested =
      initialStage && tabs.some(([value]) => value === initialStage)
        ? initialStage
        : tabs[0][0];
    setStage(requested);
  }, [initialStage, mode, courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const applications = useMemo(
    () =>
      accounts.flatMap((account) =>
        (account.applications || [])
          .filter((application) => pathwayMatches(application.pathway, pathway))
          .map((application) => ({ ...application, account })),
      ),
    [accounts, pathway],
  );
  const pathwayAccounts = useMemo(
    () =>
      accounts.filter((account) =>
        (account.applications || []).some((application) =>
          pathwayMatches(application.pathway, pathway),
        ),
      ),
    [accounts, pathway],
  );
  const preRegistrations = useMemo(
    () =>
      pathwayAccounts.flatMap((account) =>
        (account.preRegistrations || [])
          .filter(
            (item) =>
              pathwayMatches(item.course.pathway, pathway) &&
              (!courseId || item.courseId === courseId),
          )
          .map((item) => ({ ...item, account })),
      ),
    [pathwayAccounts, pathway, courseId],
  );
  const registered = useMemo(
    () =>
      applications.flatMap((application) =>
        (application.enrollments || [])
          .filter((enrollment) => !courseId || enrollment.courseId === courseId)
          .map((enrollment) => ({
            ...enrollment,
            course:
              courses.find((course) => course.id === enrollment.courseId) ||
              enrollment.course,
            account: application.account,
            application,
          })),
      ),
    [applications, courseId, courses],
  );
  const courseCompleted = (course) =>
    course?.scheduleState === "COMPLETED" ||
    course?.status === "COMPLETED" ||
    (course?.endTime && new Date(course.endTime) < new Date());
  const resultRecords = registered.filter((item) =>
    courseCompleted(item.course),
  );
  const profileChanges = useMemo(
    () =>
      pathwayAccounts
        .filter((account) => account.profileChange)
        .map((account) => ({ ...account.profileChange, account })),
    [pathwayAccounts],
  );
  const paymentRecords = preRegistrations.filter(
    (item) =>
      item.paymentStatus ||
      ["PAYMENT_PENDING", "PAYMENT_UNDER_REVIEW", "REGISTERED"].includes(
        item.status,
      ),
  );
  const retestedEnrollmentIds = new Set(
    applications
      .flatMap((application) => application.enrollments || [])
      .map((item) => item.previousEnrollmentId)
      .filter(Boolean),
  );
  const retestRecords = registered.filter(
    (item) =>
      item.workflow?.retestPending ??
      (item.status === "FAILED" && !retestedEnrollmentIds.has(item.id)),
  );
  const certificateRecords = registered.filter(
    (item) =>
      ["PROMOTED", "FAILED"].includes(item.status) &&
      (item.feedbackRequired === false || item.feedbackSubmission),
  );
  const dataByStage = {
    ACCOUNTS: applications,
    PRE_REGISTRATIONS: preRegistrations,
    PAYMENTS: paymentRecords,
    REGISTERED: registered,
    RESULTS: resultRecords,
    RETESTS: retestRecords,
    CERTIFICATES: certificateRecords,
    PROFILE_CHANGES: profileChanges,
  };

  const pendingCount = (key) => {
    if (key === "ACCOUNTS")
      return applications.filter((item) => item.status === "PENDING_REVIEW")
        .length;
    if (key === "PRE_REGISTRATIONS")
      return preRegistrations.filter((item) => item.status === "SUBMITTED")
        .length;
    if (key === "PAYMENTS")
      return paymentRecords.filter((item) => item.paymentStatus === "PENDING")
        .length;
    if (key === "PROFILE_CHANGES")
      return profileChanges.filter((item) => item.status === "PENDING").length;
    if (key === "RESULTS")
      return resultRecords.filter(
        (item) => !["PROMOTED", "FAILED"].includes(item.status),
      ).length;
    if (key === "RETESTS") return retestRecords.length;
    if (key === "CERTIFICATES")
      return certificateRecords.filter(
        (item) =>
          item.workflow?.certificatePending ??
          (!item.certificate || item.certificate.status !== "ISSUED"),
      ).length;
    return registered.length;
  };

  const stagePriority = (item) => {
    if (stage === "ACCOUNTS") return item.status === "PENDING_REVIEW" ? 0 : 1;
    if (stage === "PROFILE_CHANGES") return item.status === "PENDING" ? 0 : 1;
    if (stage === "PRE_REGISTRATIONS")
      return item.status === "SUBMITTED"
        ? 0
        : item.status === "CHANGES_REQUESTED"
          ? 1
          : 2;
    if (stage === "PAYMENTS")
      return item.paymentStatus === "PENDING"
        ? 0
        : item.paymentStatus === "FAILED"
          ? 1
          : 2;
    if (stage === "RESULTS")
      return ["PROMOTED", "FAILED"].includes(item.status) ? 1 : 0;
    if (stage === "CERTIFICATES")
      return item.workflow?.certificatePending ? 0 : 1;
    return 0;
  };
  const filtered = (dataByStage[stage] || [])
    .filter((item) => {
      const query = search.trim().toLowerCase();
      return (
        (!query ||
          `${item.account.firstName} ${item.account.lastName} ${item.account.email} ${item.course?.title || ""}`
            .toLowerCase()
            .includes(query)) &&
        (typeFilter === "ALL" ||
          item.account.applicationTypes.includes(typeFilter)) &&
        (stage !== "CERTIFICATES" ||
          (certificatePhase === "PREPARATION"
            ? !item.certificate ||
              item.certificate.status === "GENERATED" ||
              item.certificate.reissueRequired
            : ["SIGNED_UPLOADED", "ISSUED"].includes(item.certificate?.status)))
      );
    })
    .sort(
      (first, second) =>
        stagePriority(first) - stagePriority(second) ||
        new Date(second.updatedAt || second.createdAt) -
          new Date(first.updatedAt || first.createdAt),
    );

  const act = async (url, body, success) => {
    try {
      await api.patch(url, body);
      toast.success(success);
      await load();
      if (reviewItem)
        setReviewItem(
          filtered.find(
            (item) => item.id !== reviewItem.id && stagePriority(item) === 0,
          ) || null,
        );
    } catch (error) {
      toast.error(
        error.response?.data?.message || "The review could not be saved.",
      );
    }
  };
  const requestReason = (title) =>
    requestAction({
      title,
      fields: [
        {
          name: "reason",
          label: "Reason or requested changes",
          type: "textarea",
          required: true,
        },
      ],
    });
  const reviewApplication = async (item, status) => {
    const response =
      status === "APPROVED"
        ? { reason: "" }
        : await requestReason("Review application");
    if (response)
      act(
        `/assessor-programme/admin/applications/${item.id}/review`,
        { status, reason: response.reason },
        "Application review saved.",
      );
  };
  const reviewPreRegistration = async (item, status) => {
    const response =
      status === "APPROVED"
        ? { reason: "" }
        : await requestReason("Review registration");
    if (response)
      act(
        `/assessor-programme/admin/pre-registrations/${item.id}/review`,
        { status, reason: response.reason },
        "Registration review saved.",
      );
  };
  const reviewPayment = async (item, status) => {
    const remaining = Math.max(
      0,
      Number(item.paymentAmount || 0) - Number(item.paymentReceived || 0),
    );
    const response = await requestAction(
      status === "FAILED"
        ? {
            title: "Reject payment",
            danger: true,
            fields: [
              {
                name: "reason",
                label: "Rejection reason",
                type: "textarea",
                required: true,
              },
            ],
          }
        : {
            title: "Approve payment",
            fields: [
              {
                name: "receivedAmount",
                label: "Amount received",
                type: "number",
                min: 0.01,
                max: remaining,
                step: 0.01,
                required: true,
                defaultValue: remaining,
              },
            ],
          },
    );
    if (response)
      act(
        `/assessor-programme/admin/pre-registrations/${item.id}/payment`,
        {
          status,
          reason: response.reason || "",
          receivedAmount: response.receivedAmount,
          submissionId: item.paymentSubmissions?.find(
            (submission) => submission.status === "PENDING",
          )?.id,
        },
        "Payment review saved.",
      );
  };
  const reviewProfile = async (item, status) => {
    const response =
      status === "APPROVED"
        ? { reason: "" }
        : await requestReason("Review profile change");
    if (response)
      act(
        `/assessor-programme/admin/profile-changes/${item.id}/review`,
        { status, reason: response.reason },
        "Profile review saved.",
      );
  };
  const recordResult = (item, result) =>
    act(
      `/assessor-programme/admin/enrollments/${item.id}/result`,
      { result, attendanceConfirmed: true },
      result === "PASSED"
        ? item.course.pathway === "INDUCTION"
          ? "Participant passed the induction course."
          : "Participant passed and was approved as an assessor."
        : "Result recorded as retest required.",
    );

  const eligibleCourses = (applicationType) =>
    courses.filter(
      (course) =>
        pathwayMatches(course.pathway, pathway) &&
        (!applicationType || course.applicationType === applicationType) &&
        course.status === "PUBLISHED" &&
        course.registrationStatus === "OPEN" &&
        ["UPCOMING", "TO_BE_ANNOUNCED"].includes(course.scheduleState),
    );
  const submitComplimentary = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(
        "/assessor-programme/admin/enrollments/complimentary",
        complimentary,
      );
      toast.success(
        complimentary.eligibilityOverride
          ? "Complimentary registration completed with eligibility override."
          : "Complimentary registration completed.",
      );
      setComplimentary(null);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Complimentary registration could not be completed.",
      );
    } finally {
      setSaving(false);
    }
  };
  const submitRetest = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post("/assessor-programme/admin/enrollments/retest", {
        failedEnrollmentId: retest.enrollment.id,
        courseId: retest.courseId,
        reason: retest.reason,
      });
      toast.success(
        "Free retest assigned. Previous attempt and registration details were preserved.",
      );
      setRetest(null);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "The retest could not be assigned.",
      );
    } finally {
      setSaving(false);
    }
  };
  const certificateBatch = useCertificateBatch('ASSESSOR_GENERATE', load);
  const generateCertificate = item => certificateBatch.start([item.id]);
  const generateAllCertificates = async () => {
    const enrollmentIds = certificateRecords
      .filter((item) => !item.certificate && item.course.certificateApprovedAt)
      .map((item) => item.id);
    certificateBatch.start(enrollmentIds);
  };
  const issueCertificate = async (item) => {
    try {
      await api.post("/assessor-programme/admin/certificates/issue", {
        certificateIds: [item.certificate.id],
      });
      toast.success("Certificate issued to participant.");
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Certificate could not be issued.",
      );
    }
  };
  const issueAllSigned = async () => {
    const certificateIds = registered
      .filter(
        (item) =>
          item.certificate?.status === "SIGNED_UPLOADED" &&
          item.certificate.type !== "INDUCTION_INTERNAL" &&
          !item.certificate.reissueRequired,
      )
      .map((item) => item.certificate.id);
    try {
      await api.post("/assessor-programme/admin/certificates/issue", {
        certificateIds,
      });
      toast.success(`${certificateIds.length} certificate(s) issued.`);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Certificates could not be issued.",
      );
    }
  };
  const openCertificateSetup = async (course) => {
    try {
      const response = await api.get(
        `/assessor-programme/admin/courses/${course.id}/certificate-details`,
      );
      setCertificateSetup({
        course,
        form: response.data.data.details,
        approvedAt: response.data.data.approvedAt,
      });
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Certificate details could not be loaded.",
      );
    }
  };
  const saveCertificateSetup = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.put(
        `/assessor-programme/admin/courses/${certificateSetup.course.id}/certificate-details`,
        certificateSetup.form,
      );
      toast.success(
        "Certificate details saved. Review the preview and approve them.",
      );
      setCertificateSetup({ ...certificateSetup, approvedAt: null });
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Certificate details could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };
  const approveCertificateSetup = async () => {
    setSaving(true);
    try {
      await api.put(
        `/assessor-programme/admin/courses/${certificateSetup.course.id}/certificate-details`,
        certificateSetup.form,
      );
      await api.post(
        `/assessor-programme/admin/courses/${certificateSetup.course.id}/certificate-details/approve`,
      );
      toast.success("Certificate details approved. Generation is now enabled.");
      setCertificateSetup(null);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Certificate details could not be approved.",
      );
    } finally {
      setSaving(false);
    }
  };
  const reissueCertificate = async (item) => {
    const confirmed = await requestAction({
      title: "Prepare certificate for reissue",
      message: `Prepare a new unsigned certificate for ${item.account.certificateName}? The previous signed PDF will be replaced and must be signed and issued again.`,
      danger: true,
      confirmLabel: "Prepare reissue",
    });
    if (!confirmed) return;
    try {
      await api.post(
        `/assessor-programme/admin/certificates/${item.certificate.id}/reissue`,
      );
      toast.success(
        "New unsigned certificate prepared. Apply DSC and upload it again.",
      );
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Certificate could not be prepared for reissue.",
      );
    }
  };
  const profileButton = (account) => (
    <button
      className="btn btn-secondary btn-sm"
      type="button"
      onClick={() => setProfileModal(account)}
    >
      View profile
    </button>
  );
  const selectedCourse = courseId
    ? courses.find((course) => course.id === courseId)
    : null;
  const courseReadyForResults = (item) => courseCompleted(item.course);
  const accountStage = (item) => {
    if (item.status === "PENDING_REVIEW") return "Eligibility review";
    if (item.status === "CHANGES_REQUESTED")
      return "Eligibility changes requested";
    if (item.status === "REJECTED") return "Eligibility rejected";
    const attempts = item.enrollments || [];
    if (attempts.some((enrollment) => enrollment.status === "PROMOTED"))
      return item.pathway === "INDUCTION"
        ? "Induction completed"
        : "Approved assessor";
    if (attempts.some((enrollment) => enrollment.status === "FAILED"))
      return "Retest required";
    if (
      attempts.some(
        (enrollment) =>
          enrollment.course?.scheduleState === "COMPLETED" &&
          !["PROMOTED", "FAILED"].includes(enrollment.status),
      )
    )
      return "Awaiting result";
    if (
      attempts.some(
        (enrollment) => !["PROMOTED", "FAILED"].includes(enrollment.status),
      )
    )
      return "Registered in course";
    const registrations = (item.account.preRegistrations || []).filter(
      (registration) => registration.course?.pathway === item.pathway,
    );
    if (
      registrations.some(
        (registration) => registration.paymentStatus === "PENDING",
      )
    )
      return "Payment review";
    if (
      registrations.some(
        (registration) =>
          registration.status === "APPROVED" &&
          registration.paymentStatus !== "SUCCESS",
      )
    )
      return "Payment required";
    if (
      registrations.some((registration) => registration.status === "SUBMITTED")
    )
      return "Pre-registration review";
    if (
      registrations.some(
        (registration) => registration.status === "CHANGES_REQUESTED",
      )
    )
      return "Pre-registration changes requested";
    return "Eligible for courses";
  };

  const resultActions = (item) => (
    <>
      {!["PROMOTED", "FAILED"].includes(item.status) &&
        courseReadyForResults(item) && (
          <>
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={() => recordResult(item, "PASSED")}
            >
              {item.course.pathway === "INDUCTION"
                ? "Pass"
                : "Pass & approve assessor"}
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => recordResult(item, "FAILED")}
            >
              Retest required
            </button>
          </>
        )}
      {!["PROMOTED", "FAILED"].includes(item.status) &&
        !courseReadyForResults(item) && (
          <span className="badge badge-pending">
            Available after course ends
          </span>
        )}
    </>
  );

  const retestActions = (item) => (
    <button
      className="btn btn-primary btn-sm"
      type="button"
      onClick={() => setRetest({ enrollment: item, courseId: "", reason: "" })}
    >
      <RotateCcw size={15} /> Assign free retest
    </button>
  );

  const certificateActions = (item) => (
    <>
      {!["PROMOTED", "FAILED"].includes(item.status) && (
        <span className="badge badge-pending">Result required</span>
      )}
      {["PROMOTED", "FAILED"].includes(item.status) &&
        !item.course.certificateApprovedAt &&
        !item.certificate && (
          <span className="badge badge-pending">
            Certificate details approval required
          </span>
        )}
      {["PROMOTED", "FAILED"].includes(item.status) &&
        !item.certificate &&
        item.course.certificateApprovedAt && (
          <button
            className="btn btn-primary btn-sm"
            type="button"
            onClick={() => generateCertificate(item)}
          >
            <Award size={15} /> Generate certificate
          </button>
        )}
      {item.certificate && (
        <>
          {item.certificate.reissueRequired && (
            <span className="badge badge-danger">Reissue required</span>
          )}
          <a
            className="btn btn-secondary btn-sm"
            href={`/api/assessor-programme/admin/certificates/${item.certificate.id}/file`}
          >
            Unsigned PDF
          </a>
          {item.certificate.status !== "GENERATED" && (
            <a
              className="btn btn-secondary btn-sm"
              href={`/api/assessor-programme/admin/certificates/${item.certificate.id}/file?signed=1`}
            >
              Signed PDF
            </a>
          )}
          {item.course.pathway === "ASSESSOR_TRAINING" &&
            item.certificate.status === "SIGNED_UPLOADED" &&
            !item.certificate.reissueRequired && (
              <button
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() => issueCertificate(item)}
              >
                Issue
              </button>
            )}
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            onClick={() => reissueCertificate(item)}
          >
            Reissue
          </button>
          <span className="badge badge-pending">
            {item.certificate.status === 'SIGNED_UPLOADED' ? 'Signed copy uploaded · manual DSC review' : human(item.certificate.status)}
          </span>
        </>
      )}
    </>
  );

  const columns =
    stage === "ACCOUNTS"
      ? [
          "Participant",
          "Programme",
          "Application type",
          "Eligibility",
          "Current stage",
          "Actions",
        ]
      : stage === "PROFILE_CHANGES"
        ? ["Participant", "Requested change", "Status", "Actions"]
        : stage === "PAYMENTS"
          ? ["Participant", "Course", "Payment", "Method", "Actions"]
          : stage === "PRE_REGISTRATIONS"
            ? [
                "Participant",
                ...(mode === "course"
                  ? ["Eligibility", "Documents", "Payment"]
                  : ["Course", "Organisation", "Experience"]),
                "Status",
                "Actions",
              ]
            : stage === "REGISTERED"
              ? [
                  "Participant",
                  "Eligibility",
                  "Registration",
                  "Status",
                  "Actions",
                ]
              : ["RESULTS", "RETESTS"].includes(stage)
                ? ["Participant", "Result", "Actions"]
                : ["Participant", "Result", "Certificate", "Actions"];

  return (
    <div className="assessor-workflow">
      {certificateBatch.panel}
      {actionDialog}
      <Modal
        open={Boolean(reviewItem)}
        onClose={() => setReviewItem(null)}
        title="Review participant record"
        size="xl"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {reviewItem && (
          <>
            <div className="modal-body review-record-grid">
              <section>
                <h3>
                  {reviewItem.account.firstName} {reviewItem.account.lastName}
                </h3>
                <p>{reviewItem.account.email}</p>
                <p>{reviewItem.course?.title || human(reviewItem.pathway)}</p>
                {stage === "PROFILE_CHANGES" ? (
                  <ProfileChanges
                    current={reviewItem.account}
                    proposed={reviewItem.proposedData}
                    human={human}
                  />
                ) : (
                  <dl>
                    {Object.entries(
                      stage === "PRE_REGISTRATIONS"
                        ? {
                            Organisation: reviewItem.currentOrganizationName,
                            Designation: reviewItem.designation,
                            Expertise: reviewItem.expertiseAreas?.join(", "),
                            "Experience (years)":
                              reviewItem.relevantExperienceYears,
                            Address: reviewItem.permanentAddress,
                            State: reviewItem.state,
                            "Postal code": reviewItem.postalCode,
                          }
                        : {
                            Phone: reviewItem.account.phone,
                            "Application types":
                              reviewItem.account.applicationTypes
                                .map(typeLabel)
                                .join(", "),
                            Status: human(reviewItem.status),
                          },
                    ).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{String(value ?? "—")}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {reviewItem.reviewReason && (
                  <p>Previous review: {reviewItem.reviewReason}</p>
                )}
                <PaymentHistory item={reviewItem} admin />
              </section>
              <section>
                {stage === "PRE_REGISTRATIONS" && (
                  <div className="review-document-list">
                    {[
                      ["qualification", "Qualification certificate"],
                      ["cv", "CV"],
                      ...(reviewItem.qadxOriginalName
                        ? [["qadx", "QADXE certificate"]]
                        : []),
                    ].map(([kind, label]) => (
                      <a
                        key={kind}
                        className="btn btn-secondary"
                        target="_blank"
                        rel="noreferrer"
                        href={`/api/assessor-programme/admin/pre-registrations/${reviewItem.id}/documents/${kind}`}
                      >
                        {label}
                      </a>
                    ))}
                  </div>
                )}
                {stage === "PAYMENTS" && (
                  <>
                    <h4>Payment evidence</h4>
                    <p>
                      {reviewItem.paymentCurrency}{" "}
                      {Number(reviewItem.paymentReceived || 0).toFixed(2)}{" "}
                      received of{" "}
                      {Number(reviewItem.paymentAmount || 0).toFixed(2)}
                    </p>
                    <a
                      className="btn btn-secondary"
                      target="_blank"
                      rel="noreferrer"
                      href={`/api/assessor-programme/admin/pre-registrations/${reviewItem.id}/documents/payment`}
                    >
                      Open submitted proof
                    </a>
                  </>
                )}
              </section>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={() =>
                  setReviewItem(
                    filtered.find(
                      (item) =>
                        item.id !== reviewItem.id && stagePriority(item) === 0,
                    ) || null,
                  )
                }
              >
                Next pending participant
              </button>
              {stagePriority(reviewItem) === 0 &&
                (stage === "PAYMENTS" ? (
                  <>
                    <button
                      className="btn btn-secondary"
                      onClick={() => reviewPayment(reviewItem, "FAILED")}
                    >
                      Reject payment
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={() => reviewPayment(reviewItem, "SUCCESS")}
                    >
                      Approve payment
                    </button>
                  </>
                ) : (
                  ["APPROVED", "CHANGES_REQUESTED", "REJECTED"].map(
                    (status) => (
                      <button
                        key={status}
                        className={`btn ${status === "APPROVED" ? "btn-primary" : "btn-secondary"}`}
                        onClick={() =>
                          (stage === "PROFILE_CHANGES"
                            ? reviewProfile
                            : stage === "ACCOUNTS"
                              ? reviewApplication
                              : reviewPreRegistration)(reviewItem, status)
                        }
                      >
                        {status === "APPROVED"
                          ? "Approve"
                          : status === "CHANGES_REQUESTED"
                            ? "Request changes"
                            : "Reject"}
                      </button>
                    ),
                  )
                ))}
            </div>
          </>
        )}
      </Modal>
      {!fixedStage && (
        <nav
          className="assessor-workflow-tabs"
          aria-label={
            mode === "course"
              ? "Course management sections"
              : "Administrative work queues"
          }
        >
          {tabs.map(([value, text, Icon]) => (
            <button
              type="button"
              key={value}
              className={stage === value ? "active" : ""}
              onClick={() => setStage(value)}
              aria-current={stage === value ? "page" : undefined}
            >
              <span className="assessor-workflow-icon">
                <Icon size={18} />
              </span>
              <span>{text}</span>
              <NotificationCountBadge count={pendingCount(value)} />
            </button>
          ))}
        </nav>
      )}
      {stage === "CERTIFICATES" && (
        <div
          className="assessor-people-switch"
          aria-label="Certificate workflow phase"
        >
          <button
            type="button"
            className={certificatePhase === "PREPARATION" ? "active" : ""}
            onClick={() => setCertificatePhase("PREPARATION")}
          >
            Preparation & unsigned PDFs
          </button>
          <button
            type="button"
            className={certificatePhase === "SIGNED" ? "active" : ""}
            onClick={() => setCertificatePhase("SIGNED")}
          >
            Signed PDFs & issuance
          </button>
        </div>
      )}
      <div className="assessor-workflow-summary">
        <div>
          <h3>{tabs.find(([value]) => value === stage)?.[1]}</h3>
          <p>
            {filtered.length} record{filtered.length === 1 ? "" : "s"} shown
          </p>
        </div>
        <div className="assessor-workflow-actions">
          {mode === "course" && stage === "REGISTERED" && (
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={() =>
                setComplimentary({
                  accountId: "",
                  courseId: selectedCourse?.id || "",
                  reason: "",
                  eligibilityOverride: false,
                })
              }
            >
              <Gift size={15} /> Complimentary registration
            </button>
          )}
          {stage === "CERTIFICATES" && (
            <>
              {selectedCourse && (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => openCertificateSetup(selectedCourse)}
                >
                  <Award size={15} /> Certificate print details
                </button>
              )}
              {certificateRecords.some(
                (item) =>
                  !item.certificate && item.course.certificateApprovedAt,
              ) && (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={generateAllCertificates}
                >
                  <Award size={15} /> Generate unsigned certificates
                </button>
              )}
              <CertificateUpload onSaved={load} toast={toast} />
              {certificateRecords.some((item) => item.certificate) && (
                <a
                  className="btn btn-secondary btn-sm"
                  href={`/api/assessor-programme/admin/certificates/download-zip?ids=${certificateRecords
                    .filter((item) => item.certificate)
                    .map((item) => item.certificate.id)
                    .join(",")}`}
                >
                  <Download size={15} /> Download unsigned ZIP
                </a>
              )}
              {pathway === "ASSESSOR_TRAINING" &&
                certificateRecords.some(
                  (item) =>
                    item.certificate?.status === "SIGNED_UPLOADED" &&
                    !item.certificate.reissueRequired,
                ) && (
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    onClick={issueAllSigned}
                  >
                    Issue reviewed signed PDFs
                  </button>
                )}
            </>
          )}
        </div>
      </div>

      {!filtered.length ? (
        <div className="assessor-empty">
          <CheckCircle2 size={30} />
          <h3>No records here</h3>
          <p>
            {mode === "course"
              ? "Records will appear as people progress through this course."
              : "There is currently no work in this queue."}
          </p>
        </div>
      ) : (
        <div className="table-wrap assessor-table">
          <table>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const account = item.account;
                const eligibilityApplication = (
                  account.applications || []
                ).find(
                  (application) => application.pathway === item.course?.pathway,
                );
                const outcome =
                  item.status === "PROMOTED" &&
                  item.course?.pathway === "INDUCTION"
                    ? "Completed"
                    : human(item.status);
                return (
                  <tr key={`${stage}-${item.id}`}>
                    <td>
                      <strong>
                        {account.firstName} {account.lastName}
                      </strong>
                      <div className="text-muted">{account.email}</div>
                    </td>
                    {stage === "ACCOUNTS" && (
                      <>
                        <td>
                          {item.pathway === "INDUCTION"
                            ? "Induction"
                            : "Assessor Training"}
                        </td>
                        <td>
                          {account.applicationTypes.map(typeLabel).join(", ")}
                        </td>
                        <td>{human(item.status)}</td>
                        <td>
                          <span className="assessor-state-pill">
                            {accountStage(item)}
                          </span>
                        </td>
                      </>
                    )}
                    {stage === "PROFILE_CHANGES" && (
                      <>
                        <td>
                          {Object.keys(item.proposedData || {})
                            .map(human)
                            .join(", ") || "Profile details"}
                        </td>
                        <td>{human(item.status)}</td>
                      </>
                    )}
                    {stage === "PAYMENTS" && (
                      <>
                        <td>{item.course.title}</td>
                        <td>
                          <strong>
                            {item.paymentCurrency || "INR"}{" "}
                            {Number(item.paymentReceived || 0).toFixed(2)}
                          </strong>
                          <div className="text-muted">
                            of {Number(item.paymentAmount || 0).toFixed(2)}
                          </div>
                        </td>
                        <td>{human(item.paymentMethod)}</td>
                      </>
                    )}
                    {stage === "PRE_REGISTRATIONS" && mode === "queue" && (
                      <>
                        <td>{item.course.title}</td>
                        <td>
                          {item.currentOrganizationName}
                          <div className="text-muted">{item.designation}</div>
                        </td>
                        <td>{Number(item.relevantExperienceYears)} years</td>
                        <td>{human(item.status)}</td>
                      </>
                    )}
                    {stage === "PRE_REGISTRATIONS" && mode === "course" && (
                      <>
                        <td>
                          {typeLabel(item.course.applicationType)}
                          <div className="text-muted">
                            {human(
                              eligibilityApplication?.status ||
                                "PENDING_REVIEW",
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="assessor-document-links">
                            <a
                              href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/qualification`}
                            >
                              Qualification
                            </a>
                            <a
                              href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/cv`}
                            >
                              CV
                            </a>
                            {item.qadxOriginalName && (
                              <a
                                href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/qadx`}
                              >
                                QADX
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          {human(
                            item.paymentStatus ||
                              (Number(item.course.price) > 0 ||
                              Number(item.course.priceUSD) > 0
                                ? "NOT_SUBMITTED"
                                : "NOT_REQUIRED"),
                          )}
                          <div className="text-muted">
                            {item.paymentCurrency ||
                              (Number(item.course.price) > 0
                                ? "INR"
                                : "USD")}{" "}
                            {Number(item.paymentReceived || 0).toFixed(2)} /{" "}
                            {Number(item.paymentAmount || 0).toFixed(2)}
                          </div>
                        </td>
                        <td>{human(item.status)}</td>
                      </>
                    )}
                    {stage === "REGISTERED" && (
                      <>
                        <td>{typeLabel(item.course.applicationType)}</td>
                        <td>
                          {new Date(item.createdAt).toLocaleDateString()}
                          <div className="text-muted">
                            Attempt {item.attemptNumber || 1} ·{" "}
                            {human(item.source || "STANDARD")}
                          </div>
                        </td>
                        <td>{outcome}</td>
                      </>
                    )}
                    {["RESULTS", "RETESTS"].includes(stage) && (
                      <td>
                        {item.status === "FAILED" ? "Retest required" : outcome}
                      </td>
                    )}
                    {stage === "CERTIFICATES" && (
                      <>
                        <td>{outcome}</td>
                        <td>
                          {item.certificate
                            ? item.certificate.status === 'SIGNED_UPLOADED' ? 'Signed copy uploaded · manual DSC review' : human(item.certificate.status)
                            : "Not generated"}
                        </td>
                      </>
                    )}
                    <td>
                      <div className="assessor-workflow-actions">
                        {profileButton(account)}
                        {[
                          "PRE_REGISTRATIONS",
                          "PAYMENTS",
                          "PROFILE_CHANGES",
                          "ACCOUNTS",
                        ].includes(stage) && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => setReviewItem(item)}
                          >
                            Review record
                          </button>
                        )}
                        {stage === "ACCOUNTS" &&
                          item.status === "PENDING_REVIEW" && (
                            <>
                              <button
                                className="btn btn-primary btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewApplication(item, "APPROVED")
                                }
                              >
                                Approve
                              </button>
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewApplication(item, "CHANGES_REQUESTED")
                                }
                              >
                                Changes
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewApplication(item, "REJECTED")
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                        {stage === "PRE_REGISTRATIONS" &&
                          item.status === "SUBMITTED" && (
                            <>
                              <button
                                className="btn btn-primary btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewPreRegistration(item, "APPROVED")
                                }
                              >
                                Accept
                              </button>
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewPreRegistration(
                                    item,
                                    "CHANGES_REQUESTED",
                                  )
                                }
                              >
                                Changes
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewPreRegistration(item, "REJECTED")
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                        {(stage === "PAYMENTS" ||
                          (stage === "PRE_REGISTRATIONS" &&
                            mode === "course")) &&
                          item.paymentStatus === "PENDING" && (
                            <>
                              <a
                                className="btn btn-secondary btn-sm"
                                href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/payment`}
                              >
                                Payment proof
                              </a>
                              <button
                                className="btn btn-primary btn-sm"
                                type="button"
                                onClick={() => reviewPayment(item, "SUCCESS")}
                              >
                                Approve payment
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() => reviewPayment(item, "FAILED")}
                              >
                                Reject payment
                              </button>
                            </>
                          )}
                        {stage === "RESULTS" && resultActions(item)}
                        {stage === "RETESTS" && retestActions(item)}
                        {stage === "CERTIFICATES" && certificateActions(item)}
                        {stage === "PROFILE_CHANGES" &&
                          item.status === "PENDING" && (
                            <>
                              <button
                                className="btn btn-primary btn-sm"
                                type="button"
                                onClick={() => reviewProfile(item, "APPROVED")}
                              >
                                Approve
                              </button>
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() =>
                                  reviewProfile(item, "CHANGES_REQUESTED")
                                }
                              >
                                Changes
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() => reviewProfile(item, "REJECTED")}
                              >
                                Reject
                              </button>
                            </>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(complimentary)}
        onClose={() => !saving && setComplimentary(null)}
        title="Complimentary registration"
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {complimentary && (
          <form onSubmit={submitComplimentary}>
            <div className="modal-body">
              <p className="text-muted">
                Waive payment and register an approved participant. Normal admin
                registration requires an approved course registration.
              </p>
              <div className="form-grid">
                <label className="form-group">
                  <span className="form-label">Participant *</span>
                  <select
                    className="form-input"
                    required
                    value={complimentary.accountId}
                    onChange={(event) =>
                      setComplimentary({
                        ...complimentary,
                        accountId: event.target.value,
                      })
                    }
                  >
                    <option value="">Choose participant</option>
                    {pathwayAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.firstName} {account.lastName} — {account.email}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-group">
                  <span className="form-label">Course *</span>
                  <select
                    className="form-input"
                    required
                    disabled={Boolean(selectedCourse)}
                    value={complimentary.courseId}
                    onChange={(event) =>
                      setComplimentary({
                        ...complimentary,
                        courseId: event.target.value,
                      })
                    }
                  >
                    <option value="">Choose course</option>
                    {eligibleCourses()
                      .filter(
                        (course) =>
                          !complimentary.accountId ||
                          pathwayAccounts
                            .find(
                              (account) =>
                                account.id === Number(complimentary.accountId),
                            )
                            ?.applicationTypes.includes(course.applicationType),
                      )
                      .map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.title} — {typeLabel(course.applicationType)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              {currentRole === "SUPER_ADMIN" && (
                <label className="checkbox-option">
                  <input
                    type="checkbox"
                    checked={complimentary.eligibilityOverride}
                    onChange={(event) =>
                      setComplimentary({
                        ...complimentary,
                        eligibilityOverride: event.target.checked,
                      })
                    }
                  />
                  <span>
                    <strong>Eligibility override</strong>
                    <small>
                      Register without an approved course registration. This is
                      restricted to Super Admins and recorded.
                    </small>
                  </span>
                </label>
              )}
              <label className="form-group">
                <span className="form-label">
                  {complimentary.eligibilityOverride
                    ? "Eligibility override reason"
                    : "Complimentary registration reason"}{" "}
                  *
                </span>
                <textarea
                  className="form-input"
                  required
                  maxLength="1000"
                  value={complimentary.reason}
                  onChange={(event) =>
                    setComplimentary({
                      ...complimentary,
                      reason: event.target.value,
                    })
                  }
                />
              </label>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setComplimentary(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? "Registering…" : "Confirm registration"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(retest)}
        onClose={() => !saving && setRetest(null)}
        title="Assign free retest"
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {retest && (
          <form onSubmit={submitRetest}>
            <div className="modal-body">
              <p>
                <strong>
                  {retest.enrollment.account.firstName}{" "}
                  {retest.enrollment.account.lastName}
                </strong>{" "}
                requires a retest after attempt{" "}
                {retest.enrollment.attemptNumber || 1} in{" "}
                <strong>{retest.enrollment.course.title}</strong>.
              </p>
              <p className="text-muted">
                Their approved registration and earlier attempt remain in the
                history. No new payment is required.
              </p>
              <label className="form-group">
                <span className="form-label">Replacement course *</span>
                <select
                  className="form-input"
                  required
                  value={retest.courseId}
                  onChange={(event) =>
                    setRetest({ ...retest, courseId: event.target.value })
                  }
                >
                  <option value="">Choose another course</option>
                  {eligibleCourses(retest.enrollment.course.applicationType)
                    .filter(
                      (course) => course.id !== retest.enrollment.courseId,
                    )
                    .map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.title}
                      </option>
                    ))}
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">
                  Retest reason / internal note *
                </span>
                <textarea
                  className="form-input"
                  required
                  maxLength="1000"
                  value={retest.reason}
                  onChange={(event) =>
                    setRetest({ ...retest, reason: event.target.value })
                  }
                />
              </label>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRetest(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? "Assigning…" : "Assign free retest"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(certificateSetup)}
        onClose={() => !saving && setCertificateSetup(null)}
        title="Confirm certificate print details"
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {certificateSetup && (
          <form onSubmit={saveCertificateSetup}>
            <div className="modal-body">
              <p>
                <strong>{certificateSetup.course.title}</strong>
              </p>
              <p className="text-muted">
                Saving any edit removes the previous approval. Certificate
                generation remains blocked until these exact details are
                approved again.
              </p>
              <div className="form-grid">
                {[
                  ["printedTitle", "Printed course title"],
                  ["applicableStandard", "Applicable ISO standard"],
                  ["numberPrefix", "Certificate number prefix"],
                  ["successfulWording", "Passed assessor wording"],
                  ["participationWording", "Failed participant wording"],
                  ["inductionWording", "Induction wording"],
                  ["dateText", "Training date wording"],
                  ["modeText", "Mode wording"],
                  ["venueText", "Venue / location"],
                  ["organisationName", "Organisation name"],
                  ["signatoryOneName", "First signatory"],
                  ["signatoryOneTitle", "First signatory designation"],
                  ["signatoryTwoName", "Second signatory"],
                  ["signatoryTwoTitle", "Second signatory designation"],
                  ["officeAddress", "Office address"],
                  ["website", "Website"],
                ].map(([name, text]) => (
                  <label className="form-group" key={name}>
                    <span className="form-label">
                      {text}
                      {name === "venueText" ? "" : " *"}
                    </span>
                    <input
                      className="form-input"
                      required={name !== "venueText"}
                      value={certificateSetup.form[name] || ""}
                      onChange={(event) =>
                        setCertificateSetup({
                          ...certificateSetup,
                          form: {
                            ...certificateSetup.form,
                            [name]: event.target.value,
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label className="checkbox-option">
                <input
                  type="checkbox"
                  checked={certificateSetup.form.includeStandard !== false}
                  onChange={(event) =>
                    setCertificateSetup({
                      ...certificateSetup,
                      form: {
                        ...certificateSetup.form,
                        includeStandard: event.target.checked,
                      },
                    })
                  }
                />
                <span>
                  <strong>Append the ISO standard to the printed title</strong>
                  <small>
                    Turn this off when the title already contains the standard.
                  </small>
                </span>
              </label>
              <div className="assessor-history-card">
                <strong>Certificate heading preview</strong>
                <p>
                  {`${certificateSetup.form.printedTitle || ""}${certificateSetup.form.includeStandard === false ? "" : ` FOR ${certificateSetup.form.applicableStandard || ""}`}`.toUpperCase()}
                </p>
                <strong>Schedule and venue preview</strong>
                <p>
                  held {certificateSetup.form.dateText} (
                  {certificateSetup.form.modeText})
                  {certificateSetup.form.venueText
                    ? ` at ${certificateSetup.form.venueText}`
                    : ""}
                  .
                </p>
              </div>
              {certificateSetup.approvedAt && (
                <p className="badge badge-success">
                  Approved{" "}
                  {new Date(certificateSetup.approvedAt).toLocaleString()}
                </p>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCertificateSetup(null)}
                disabled={saving}
              >
                Close
              </button>
              <button className="btn btn-secondary" disabled={saving}>
                Save details
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving || !certificateSetup.form.printedTitle}
                onClick={approveCertificateSetup}
              >
                Confirm and approve
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
