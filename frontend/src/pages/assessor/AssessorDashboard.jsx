import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  UserRound,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../api/axios";
import Loader, { InlineLoader } from "../../components/ui/Loader";
import { formatCurrency } from "../../utils/formatters";
import PaymentHistory from "../../components/payment/PaymentHistory";
import LoadError from "../../components/ui/LoadError";
import Modal from "../../components/ui/Modal";
import PaymentQrPanel from "../../components/payment/PaymentQrPanel";
import { useToast } from "../../components/ui/Toast";
import {
  assessorCourseRegistration,
  formatAssessorCourseDate,
  isAssessorCourseCompleted,
} from "../../utils/assessorCourse";

const TYPES = [
  ["TESTING_CALIBRATION", "Testing & Calibration — ISO/IEC 17025"],
  ["MEDICAL_TESTING", "Medical Testing — ISO 15189"],
  [
    "PROFICIENCY_TESTING_PROVIDER",
    "Proficiency Testing Provider (PTP) — ISO/IEC 17043",
  ],
  [
    "REFERENCE_MATERIAL_PRODUCER",
    "Reference Material Producers (RMP) — ISO 17034",
  ],
  ["INSPECTION_BODY", "Inspection Bodies (IB) — ISO/IEC 17020"],
];
const EXPERTISE = {
  TESTING_CALIBRATION: [
    "Testing — Biological",
    "Testing — Chemical",
    "Testing — Electrical",
    "Testing — Electronics",
    "Testing — Fluid Flow",
    "Testing — Forensic",
    "Testing — Mechanical",
    "Testing — Non-Destructive Testing (NDT)",
    "Testing — Photometry",
    "Testing — Radiological",
    "Testing — Diagnostic Radiology QA Testing",
    "Testing — Software & IT System Testing",
    "Calibration — Electro Technical",
    "Calibration — Fluid Flow",
    "Calibration — Mechanical",
    "Calibration — Optical",
    "Calibration — Radiological",
    "Calibration — Thermal",
    "Calibration — Medical Devices",
    "Calibration — Chemical",
  ],
  MEDICAL_TESTING: [
    "Clinical Biochemistry",
    "Clinical Pathology",
    "Cytopathology",
    "Cytogenetics",
    "Flow Cytometry",
    "Hematology",
    "Histopathology",
    "Microbiology and Infectious Disease Serology",
    "Molecular Testing",
    "Medical Imaging",
  ],
  REFERENCE_MATERIAL_PRODUCER: [
    "Chemical Composition",
    "Biological and Clinical Properties",
    "Physical Properties",
    "Engineering Properties",
    "Miscellaneous Properties",
  ],
  PROFICIENCY_TESTING_PROVIDER: ["Calibration", "Testing", "Medical"],
  INSPECTION_BODY: [
    "Food products, beverages and tobacco",
    "Textiles and textile products",
    "Chemicals, chemical products and fibers",
    "Rubber and plastic products",
    "Basic metals and fabricated metal products",
    "Machinery and equipment",
    "Electrical and optical equipment",
    "Other transport equipment",
    "Manufacturing not elsewhere classified",
    "Water supply",
  ],
};
const label = (value) =>
  String(value || "")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
const typeLabel = (value) =>
  TYPES.find(([key]) => key === value)?.[1] || label(value);
const priceLabel = (course) =>
  Number(course.price) > 0
    ? `₹${Number(course.price).toLocaleString("en-IN")}`
    : Number(course.priceUSD) > 0
      ? `$${Number(course.priceUSD).toFixed(2)}`
      : "Free";
const TABS = [
  ["OVERVIEW", "Overview", LayoutDashboard],
  ["BROWSE", "Available Courses", BookOpen],
  ["APPLICATIONS", "My Registrations", ClipboardList],
  ["PAYMENTS", "Payments", CreditCard],
  ["COURSES", "My Courses", BookOpen],
  ["CERTIFICATES", "Certificates", Award],
  ["PROFILE", "Profile", UserRound],
];

function ProgrammeJourney({ enrollment, onFeedback }) {
  const completed = isAssessorCourseCompleted(enrollment.course);
  const resultRecorded = ["PROMOTED", "FAILED"].includes(enrollment.status);
  const finalComplete =
    enrollment.course.pathway === "INDUCTION"
      ? resultRecorded
      : Boolean(
          enrollment.certificate &&
          (enrollment.certificate.status === "ISSUED" ||
            enrollment.certificate.hasIssuedRevision),
        );
  const steps = [
    ["Eligibility", true],
    ["Payment", true],
    ["Enrolled", true],
    ["Training", completed],
    ["Result", resultRecorded],
    [
      "Feedback",
      Boolean(
        enrollment.feedbackSubmission || enrollment.feedbackRequired === false,
      ),
    ],
    [
      enrollment.course.pathway === "INDUCTION" ? "Completed" : "Certificate",
      finalComplete,
    ],
  ];
  const firstPending = steps.findIndex(([, done]) => !done);
  const [selected, setSelected] = useState(
    firstPending === -1 ? steps.length - 1 : firstPending,
  );
  const selectedLabel = steps[selected][0];
  const message =
    selectedLabel === "Training"
      ? enrollment.course.scheduleType === "TO_BE_ANNOUNCED"
        ? "The schedule will be announced by IQAS."
        : "Attend the scheduled course using the access information below."
      : selectedLabel === "Result"
        ? "Waiting for IQAS to record the confirmed pass or fail outcome."
        : selectedLabel === "Feedback"
          ? enrollment.feedbackRequired === false
            ? "Feedback was waived by IQAS."
            : enrollment.feedbackSubmission
              ? "Feedback has been submitted."
              : "Complete the course feedback form to continue."
          : selectedLabel === "Certificate"
            ? finalComplete
              ? "Your signed certificate is available."
              : "Waiting for IQAS to prepare and issue the signed certificate."
            : selectedLabel === "Completed"
              ? "Your induction completion has been recorded by IQAS."
              : `${selectedLabel} has been completed.`;
  return (
    <div className="programme-journey">
      <div className="programme-journey-track">
        {steps.map(([name, done], index) => (
          <button
            type="button"
            key={name}
            className={`${done ? "complete" : ""} ${index === firstPending ? "current" : ""} ${index === selected ? "selected" : ""}`}
            onClick={() => setSelected(index)}
          >
            <span>{done ? "✓" : index + 1}</span>
            <small>{name}</small>
          </button>
        ))}
      </div>
      <div className="programme-journey-next">
        <div>
          <span>{steps[selected][1] ? "Completed" : "Next step"}</span>
          <strong>{selectedLabel}</strong>
          <p>{message}</p>
        </div>
        {selectedLabel === "Feedback" &&
          enrollment.feedbackRequired !== false &&
          !enrollment.feedbackSubmission &&
          completed && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => onFeedback(enrollment)}
            >
              Complete feedback
            </button>
          )}
      </div>
    </div>
  );
}

export default function AssessorDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedCourseId = Number(searchParams.get("course")) || null;
  const [data, setData] = useState();
  const [courses, setCourses] = useState([]);
  const tab = TABS.some(([key]) => key === searchParams.get("tab"))
    ? searchParams.get("tab")
    : focusedCourseId
      ? "BROWSE"
      : "OVERVIEW";
  const setTab = (value) =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("tab", value);
      return next;
    });
  const [loadError, setLoadError] = useState("");
  const [courseView, setCourseView] = useState("UPCOMING");
  const [editingProfile, setEditingProfile] = useState(false);
  const [profile, setProfile] = useState(null);
  const [preCourse, setPreCourse] = useState(null);
  const [preForm, setPreForm] = useState(null);
  const [paymentItem, setPaymentItem] = useState(null);
  const [payment, setPayment] = useState({
    currency: "INR",
    paymentMethod: "UPI",
    gstNumber: "",
    transactionId: "",
    paymentProof: null,
  });
  const [feedbackItem, setFeedbackItem] = useState(null);
  const [feedbackForm, setFeedbackForm] = useState(null);
  const [feedbackAnswers, setFeedbackAnswers] = useState({});
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const load = useCallback(
    () =>
      Promise.all([
        api.get("/assessor-programme/me"),
        api.get("/assessor-programme/courses"),
      ])
        .then(([me, available]) => {
          setLoadError("");
          setData(me.data.data);
          setCourses(available.data.data);
        })
        .catch((error) => {
          if (error.response?.status === 401) navigate("/assessor/login");
          else
            setLoadError(
              error.response?.data?.message ||
                "Unable to load your programme. Please retry.",
            );
        }),
    [navigate],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!focusedCourseId || !courses.length) return;
    const course = courses.find((item) => item.id === focusedCourseId);
    if (course?.scheduleState === "COMPLETED") setCourseView("PAST");
    requestAnimationFrame(() =>
      document
        .getElementById(`assessor-course-${focusedCourseId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }, [focusedCourseId, courses]);
  useEffect(() => {
    if (!preCourse || !preForm) return;
    const { qualification, qadx, cv, existing, ...draft } = preForm;
    void qualification;
    void qadx;
    void cv;
    void existing;
    sessionStorage.setItem(
      `iqas-assessor-prereg-${preCourse.id}`,
      JSON.stringify(draft),
    );
  }, [preCourse, preForm]);
  const enrollments = useMemo(
    () =>
      data?.applications.flatMap((application) => application.enrollments) ||
      [],
    [data],
  );
  const paymentRecords = useMemo(() => {
    if (!data) return [];
    const records = data.preRegistrations.filter(
      (item) =>
        Number(item.course.price) > 0 ||
        Number(item.course.priceUSD) > 0 ||
        item.paymentStatus ||
        item.paymentRemarks,
    );
    const linked = new Set(records.map((item) => item.id));
    const waived = enrollments
      .filter(
        (item) =>
          item.paymentWaived &&
          (!item.preRegistrationId || !linked.has(item.preRegistrationId)),
      )
      .map((item) => ({
        id: `waived-${item.id}`,
        course: item.course,
        status: "REGISTERED",
        paymentStatus: null,
        paymentCurrency: "INR",
        paymentMethod: null,
        paymentAmount: 0,
        paymentReceived: 0,
        paymentRemarks: `Payment waived: ${item.waiverReason || label(item.source)}`,
      }));
    return [...records, ...waived];
  }, [data, enrollments]);
  if (loadError) return <LoadError message={loadError} onRetry={load} />;
  if (!data) return <Loader fullPage />;
  const hasAssessorProgramme =
    data.isAssessor ||
    data.applications.some((item) => item.pathway === "ASSESSOR_TRAINING");
  const visibleTabs = TABS.filter(
    ([value]) => value !== "CERTIFICATES" || hasAssessorProgramme,
  );
  const logout = async () => {
    await api.post("/assessor-programme/logout");
    localStorage.removeItem("iqas_assessor");
    navigate("/assessor");
  };
  const closePreRegistration = () => {
    if (saving) return;
    setPreCourse(null);
    setPreForm(null);
  };
  const closePayment = () => {
    if (saving) return;
    setPaymentItem(null);
    setPayment({
      currency: "INR",
      paymentMethod: "UPI",
      gstNumber: "",
      transactionId: "",
      paymentProof: null,
    });
  };
  const openPayment = (item) => {
    const currency =
      item.paymentCurrency || (Number(item.course.price) > 0 ? "INR" : "USD");
    setPayment({
      currency,
      paymentMethod: "UPI",
      gstNumber: "",
      transactionId: "",
      paymentProof: null,
    });
    setPaymentItem(item);
  };
  const startProfileEdit = () => {
    const source = data.profileChange?.proposedData || data;
    setProfile({
      firstName: source.firstName,
      lastName: source.lastName,
      certificateName:
        source.certificateName || `${source.firstName} ${source.lastName}`,
      phone: source.phone,
      address: source.address,
      city: source.city,
      state: source.state,
      country: source.country,
      postalCode: source.postalCode,
      dateOfBirth: source.dateOfBirth
        ? new Date(source.dateOfBirth).toISOString().slice(0, 10)
        : "",
      applicationTypes: source.applicationTypes || [],
    });
    setEditingProfile(true);
  };
  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch("/assessor-programme/me", profile);
      toast.success("Profile changes submitted for admin verification.");
      setEditingProfile(false);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Could not submit profile changes.",
      );
    } finally {
      setSaving(false);
    }
  };
  const openPreRegistration = (course) => {
    const existing = data.preRegistrations.find(
      (item) => item.courseId === course.id,
    );
    let draft = {};
    try {
      draft = JSON.parse(
        sessionStorage.getItem(`iqas-assessor-prereg-${course.id}`) || "{}",
      );
    } catch {
      draft = {};
    }
    setPreCourse(course);
    setPreForm({
      currentOrganizationName:
        existing?.currentOrganizationName ||
        draft.currentOrganizationName ||
        "",
      designation: existing?.designation || draft.designation || "",
      expertiseAreas: existing?.expertiseAreas || draft.expertiseAreas || [],
      relevantExperienceYears:
        existing?.relevantExperienceYears ||
        draft.relevantExperienceYears ||
        "",
      permanentAddress:
        existing?.permanentAddress ||
        draft.permanentAddress ||
        data.address ||
        "",
      state: existing?.state || draft.state || data.state || "",
      postalCode:
        existing?.postalCode || draft.postalCode || data.postalCode || "",
      qualification: null,
      qadx: null,
      cv: null,
      existing,
    });
  };
  const submitPreRegistration = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(preForm).forEach(([key, value]) => {
        if (key === "existing") return;
        if (key === "expertiseAreas") body.append(key, JSON.stringify(value));
        else if (value !== null) body.append(key, value);
      });
      await api.post(
        `/assessor-programme/courses/${preCourse.id}/pre-register`,
        body,
      );
      sessionStorage.removeItem(`iqas-assessor-prereg-${preCourse.id}`);
      toast.success("Pre-registration submitted for admin review.");
      setPreCourse(null);
      setPreForm(null);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Could not submit pre-registration.",
      );
    } finally {
      setSaving(false);
    }
  };
  const submitPayment = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(payment).forEach(
        ([key, value]) => value !== null && body.append(key, value),
      );
      await api.post(
        `/assessor-programme/pre-registrations/${paymentItem.id}/payment`,
        body,
      );
      toast.success("Payment submitted for admin review.");
      setPaymentItem(null);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not submit payment.");
    } finally {
      setSaving(false);
    }
  };
  const openFeedback = async (enrollment) => {
    try {
      const response = await api.get(
        `/feedback/assessor/enrollments/${enrollment.id}`,
      );
      setFeedbackItem(enrollment);
      setFeedbackForm(response.data.data);
      setFeedbackAnswers(
        Object.fromEntries(
          (response.data.data.submission?.answers || []).map((answer) => [
            answer.questionId,
            answer.value,
          ]),
        ),
      );
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Feedback form could not be loaded.",
      );
    }
  };
  const submitFeedback = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/feedback/assessor/enrollments/${feedbackItem.id}`, {
        answers: feedbackForm.form.questions.map((question) => ({
          questionId: question.id,
          value: feedbackAnswers[question.id],
        })),
      });
      toast.success("Thank you. Your feedback was submitted.");
      setFeedbackItem(null);
      setFeedbackForm(null);
      await load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Feedback could not be submitted.",
      );
    } finally {
      setSaving(false);
    }
  };
  const isPast = (course) => isAssessorCourseCompleted(course);
  const visibleCourses = courses.filter((course) =>
    courseView === "PAST" ? isPast(course) : !isPast(course),
  );
  const courseCard = (course) => {
    const pre = data.preRegistrations.find(
      (item) => item.courseId === course.id,
    );
    const programme = data.applications.find(
      (item) => item.pathway === course.pathway,
    );
    const programmeApproved = [
      "APPROVED",
      "COURSE_ASSIGNED",
      "PASSED",
      "PROMOTED_TO_ASSESSOR",
    ].includes(programme?.status);
    const availability = assessorCourseRegistration(course);
    return (
      <article
        id={`assessor-course-${course.id}`}
        className={`assessor-dashboard-course${focusedCourseId === course.id ? " is-focused" : ""}`}
        key={course.id}
      >
        {course.imageUrl && <img src={course.imageUrl} alt="" />}
        <div>
          <div className="assessor-course-badges">
            <span>{label(course.pathway)}</span>
            <span>{label(course.scheduleState)}</span>
          </div>
          <h3>{course.title}</h3>
          <p>{course.description}</p>
          <dl>
            <div>
              <dt>Category</dt>
              <dd>{typeLabel(course.applicationType)}</dd>
            </div>
            <div>
              <dt>Schedule</dt>
              <dd>
                {course.scheduleState === "TO_BE_ANNOUNCED"
                  ? "To be announced"
                  : formatAssessorCourseDate(course)}
              </dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>
                {priceLabel(course)}
                {Number(course.price) > 0 &&
                  Number(course.priceUSD) > 0 &&
                  ` / $${Number(course.priceUSD).toFixed(2)}`}
              </dd>
            </div>
            {course.trainer && (
              <div>
                <dt>Instructor</dt>
                <dd>
                  {course.trainer.firstName} {course.trainer.lastName}
                </dd>
              </div>
            )}
          </dl>
          {pre ? (
            <div
              className={`assessor-course-stage${pre.status === "PAYMENT_PENDING" ? " payment-due" : ""}`}
            >
              <strong>
                {pre.status === "PAYMENT_PENDING"
                  ? "Payment required"
                  : `Pre-registration: ${label(pre.status)}`}
              </strong>
              {pre.status === "PAYMENT_PENDING" && (
                <p>
                  {pre.paymentAmount != null ? (
                    <>
                      Remaining balance:{" "}
                      {formatCurrency(
                        Math.max(
                          0,
                          Number(pre.paymentAmount) -
                            Number(pre.paymentReceived || 0),
                        ),
                        pre.paymentCurrency,
                      )}
                      .
                    </>
                  ) : (
                    <>Pay {priceLabel(course)} to complete your registration.</>
                  )}
                </p>
              )}
              {pre.status === "PAYMENT_UNDER_REVIEW" && (
                <p>Your payment receipt is awaiting admin approval.</p>
              )}
              {pre.reviewReason && <p>Admin note: {pre.reviewReason}</p>}
              {["CHANGES_REQUESTED", "REJECTED"].includes(pre.status) &&
                availability.open &&
                programmeApproved && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => openPreRegistration(course)}
                  >
                    Update and resubmit
                  </button>
                )}
              {pre.status === "PAYMENT_PENDING" && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => openPayment(pre)}
                >
                  Make payment
                </button>
              )}
            </div>
          ) : availability.open && programmeApproved ? (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => openPreRegistration(course)}
            >
              Start pre-registration
            </button>
          ) : (
            <p className="text-muted">
              {!programmeApproved
                ? "Your programme application must be approved before pre-registration."
                : availability.reason}
            </p>
          )}
        </div>
      </article>
    );
  };
  return (
    <main className="container assessor-dashboard-page">
      <header className="assessor-dashboard-header">
        <div>
          <span className="assessor-eyebrow">IQAS special programmes</span>
          <h1>
            {data.isAssessor ? "Assessor Portal" : "My Assessor Programme"}
          </h1>
          <p>
            Welcome, {data.firstName} {data.lastName}
          </p>
        </div>
        <div className="assessor-dashboard-header-actions">
          <Link className="btn btn-secondary" to="/assessor">
            <ArrowLeft size={16} /> Programme home
          </Link>
          <button className="btn btn-secondary" onClick={logout}>
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>
      <div className="assessor-dashboard-shell">
        <aside className="assessor-dashboard-sidebar">
          <Link className="assessor-sidebar-home" to="/assessor">
            <ArrowLeft size={16} />
            <span>Programme home</span>
          </Link>
          <div className="assessor-sidebar-label">Your programme</div>
          <nav
            className="assessor-dashboard-tabs"
            aria-label="Assessor dashboard sections"
          >
            {visibleTabs.map(([value, text, Icon]) => (
              <button
                key={value}
                className={tab === value ? "active" : ""}
                onClick={() => setTab(value)}
                aria-current={tab === value ? "page" : undefined}
              >
                <span className="assessor-tab-icon">
                  <Icon size={18} />
                </span>
                <span>{text}</span>
              </button>
            ))}
          </nav>
          <div className="assessor-sidebar-help">
            <strong>Need assistance?</strong>
            <span>
              Contact IQAS if you need help with an application or payment.
            </span>
          </div>
        </aside>
        <div className="assessor-dashboard-content">
          {tab === "COURSES" && enrollments.length > 0 && (
            <section className="assessor-dashboard-panel assessor-journey-list">
              <div className="assessor-panel-heading">
                <div>
                  <h2>Course progress</h2>
                  <p>
                    Select a step to see what is complete and what IQAS or the
                    participant needs to do next.
                  </p>
                </div>
              </div>
              {enrollments.map((enrollment) => (
                <article className="card" key={`journey-${enrollment.id}`}>
                  <div className="assessor-course-badges">
                    <span>{label(enrollment.course.pathway)}</span>
                    <span>Attempt {enrollment.attemptNumber || 1}</span>
                  </div>
                  <h3>{enrollment.course.title}</h3>
                  <ProgrammeJourney
                    enrollment={enrollment}
                    onFeedback={openFeedback}
                  />
                </article>
              ))}
            </section>
          )}
          {tab === "OVERVIEW" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-overview-grid">
                <article>
                  <span>Programme status</span>
                  <strong>
                    {data.isAssessor
                      ? "Approved Assessor"
                      : label(data.applications[0]?.status || "Pending")}
                  </strong>
                  <p>
                    {data.profileChange
                      ? "Profile changes are awaiting admin review."
                      : data.applications.some((item) =>
                            [
                              "APPROVED",
                              "COURSE_ASSIGNED",
                              "PASSED",
                              "PROMOTED_TO_ASSESSOR",
                            ].includes(item.status),
                          )
                        ? "Your verified profile is active."
                        : "Your eligibility is awaiting review."}
                  </p>
                </article>
                <article>
                  <span>Course applications</span>
                  <strong>{data.preRegistrations.length}</strong>
                  <p>
                    Pre-registrations submitted across your eligible programmes.
                  </p>
                </article>
                <article>
                  <span>Registered courses</span>
                  <strong>{enrollments.length}</strong>
                  <p>Courses for which registration has been completed.</p>
                </article>
              </div>
              <div className="card">
                <h2>Next actions</h2>
                {data.profileChange && (
                  <p>
                    <strong>Profile review:</strong>{" "}
                    {label(data.profileChange.status)}
                    {data.profileChange.reviewReason &&
                      ` — ${data.profileChange.reviewReason}`}
                  </p>
                )}
                {data.applications
                  .filter((item) =>
                    ["CHANGES_REQUESTED", "REJECTED"].includes(item.status),
                  )
                  .map((item) => (
                    <p key={`application-${item.id}`}>
                      <strong>{label(item.pathway)} application:</strong>{" "}
                      {label(item.status)}
                      {item.reviewReason && ` — ${item.reviewReason}`}
                      {item.status === "CHANGES_REQUESTED" && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setTab("PROFILE");
                            startProfileEdit();
                          }}
                        >
                          Update details and resubmit
                        </button>
                      )}
                    </p>
                  ))}
                {data.preRegistrations
                  .filter(
                    (item) =>
                      [
                        "PAYMENT_PENDING",
                        "CHANGES_REQUESTED",
                        "REJECTED",
                      ].includes(item.status) ||
                      item.paymentStatus === "FAILED",
                  )
                  .map((item) => (
                    <p key={item.id}>
                      <strong>
                        {item.status === "PAYMENT_PENDING"
                          ? "Payment required"
                          : item.paymentStatus === "FAILED"
                            ? "Payment needs resubmission"
                            : "Pre-registration needs attention"}
                        :
                      </strong>{" "}
                      {item.course.title}
                      {item.reviewReason && ` — ${item.reviewReason}`}
                      {item.paymentRemarks && ` — ${item.paymentRemarks}`}
                    </p>
                  ))}
                {enrollments
                  .filter((item) => item.certificate?.reissueRequired)
                  .map((item) => (
                    <p key={`certificate-${item.id}`}>
                      <strong>Certificate update in progress:</strong>{" "}
                      {item.course.title}. Your previously issued revision
                      remains downloadable until the replacement is issued.
                    </p>
                  ))}
                {!data.profileChange &&
                  !data.applications.some((item) =>
                    ["CHANGES_REQUESTED", "REJECTED"].includes(item.status),
                  ) &&
                  !data.preRegistrations.some(
                    (item) =>
                      [
                        "PAYMENT_PENDING",
                        "CHANGES_REQUESTED",
                        "REJECTED",
                      ].includes(item.status) ||
                      item.paymentStatus === "FAILED",
                  ) &&
                  !enrollments.some(
                    (item) => item.certificate?.reissueRequired,
                  ) && (
                    <p className="text-muted">
                      You have no urgent actions right now. Browse eligible
                      courses when you are ready.
                    </p>
                  )}
              </div>
            </section>
          )}
          {tab === "BROWSE" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-panel-heading">
                <div>
                  <h2>Browse eligible courses</h2>
                  <p>
                    Courses are matched against your verified application types
                    and programme.
                  </p>
                </div>
                <div className="assessor-subtabs">
                  <button
                    className={courseView === "UPCOMING" ? "active" : ""}
                    onClick={() => setCourseView("UPCOMING")}
                  >
                    Upcoming
                  </button>
                  <button
                    className={courseView === "PAST" ? "active" : ""}
                    onClick={() => setCourseView("PAST")}
                  >
                    Past
                  </button>
                </div>
              </div>
              {visibleCourses.length ? (
                <div className="assessor-dashboard-course-grid">
                  {visibleCourses.map(courseCard)}
                </div>
              ) : (
                <div className="empty-state">
                  No {courseView.toLowerCase()} courses match your verified
                  categories.
                </div>
              )}
            </section>
          )}
          {tab === "APPLICATIONS" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-panel-heading">
                <div>
                  <h2>My registrations</h2>
                  <p>
                    Track programme approval, course pre-registration, requested
                    changes, and the next required step.
                  </p>
                </div>
              </div>
              {data.applications.map((application) => (
                <article className="card" key={application.id}>
                  <h3>{label(application.pathway)}</h3>
                  <p>
                    <strong>Programme status:</strong>{" "}
                    {label(application.status)}
                  </p>
                  {application.reviewReason && (
                    <p>
                      <strong>Admin note:</strong> {application.reviewReason}
                    </p>
                  )}
                  {data.preRegistrations
                    .filter(
                      (item) => item.course.pathway === application.pathway,
                    )
                    .map((item) => (
                      <div className="assessor-application-row" key={item.id}>
                        <div>
                          <strong>{item.course.title}</strong>
                          <span>{label(item.status)}</span>
                        </div>
                        {item.reviewReason && <p>{item.reviewReason}</p>}
                        {item.status === "PAYMENT_PENDING" && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => openPayment(item)}
                          >
                            Continue to payment
                          </button>
                        )}
                      </div>
                    ))}
                </article>
              ))}
            </section>
          )}
          {tab === "PAYMENTS" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-panel-heading">
                <div>
                  <h2>Payments</h2>
                  <p>
                    Track payment requirements, submitted receipts, and
                    administrator verification.
                  </p>
                </div>
              </div>
              {paymentRecords.length ? (
                <div className="assessor-payment-list">
                  {paymentRecords.map((item) => {
                    const selectedCurrency =
                      item.paymentCurrency ||
                      (Number(item.course.price) > 0 ? "INR" : "USD");
                    const required = Number(
                      item.paymentAmount ??
                        (selectedCurrency === "USD"
                          ? item.course.priceUSD
                          : item.course.price),
                    );
                    const received = Number(item.paymentReceived || 0);
                    const status =
                      item.paymentStatus === "SUCCESS" &&
                      item.status === "REGISTERED"
                        ? "APPROVED"
                        : item.paymentStatus === "PENDING" ||
                            item.status === "PAYMENT_UNDER_REVIEW"
                          ? "UNDER_REVIEW"
                          : item.paymentStatus === "FAILED"
                            ? "REJECTED"
                            : item.status === "REGISTERED" &&
                                item.paymentRemarks?.startsWith(
                                  "Payment waived:",
                                )
                              ? "WAIVED"
                              : "PAYMENT_REQUIRED";
                    return (
                      <article className="assessor-payment-card" key={item.id}>
                        <div className="assessor-payment-card-head">
                          <div>
                            <span>{label(item.course.pathway)}</span>
                            <h3>{item.course.title}</h3>
                          </div>
                          <strong
                            className={`assessor-payment-status status-${status.toLowerCase()}`}
                          >
                            {label(status)}
                          </strong>
                        </div>
                        <div className="assessor-payment-facts">
                          <div>
                            <span>Amount</span>
                            <strong>
                              {selectedCurrency === "USD"
                                ? `$${required.toFixed(2)}`
                                : `₹${required.toLocaleString("en-IN")}`}
                            </strong>
                          </div>
                          <div>
                            <span>Received</span>
                            <strong>
                              {selectedCurrency === "USD"
                                ? `$${received.toFixed(2)}`
                                : `₹${received.toLocaleString("en-IN")}`}
                            </strong>
                          </div>
                          <div>
                            <span>Method</span>
                            <strong>
                              {item.paymentMethod
                                ? label(item.paymentMethod)
                                : "Not selected"}
                            </strong>
                          </div>
                          <div>
                            <span>Reference</span>
                            <strong>{item.transactionId || "—"}</strong>
                          </div>
                        </div>
                        <PaymentHistory item={item} />
                        {item.paymentRemarks && (
                          <p className="assessor-payment-note">
                            <strong>Admin note:</strong> {item.paymentRemarks}
                          </p>
                        )}
                        {status === "PAYMENT_REQUIRED" && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => openPayment(item)}
                          >
                            Make payment
                          </button>
                        )}
                        {status === "REJECTED" && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => openPayment(item)}
                          >
                            Submit payment again
                          </button>
                        )}
                        {status === "UNDER_REVIEW" && (
                          <p className="text-muted">
                            Your receipt has been submitted. Registration will
                            be completed after admin approval.
                          </p>
                        )}
                        {status === "APPROVED" && (
                          <p className="text-muted">
                            Payment accepted and course registration completed.
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state">
                  <CreditCard size={30} />
                  <h3>No payment records</h3>
                  <p>
                    Course payments will appear here after your pre-registration
                    is approved.
                  </p>
                </div>
              )}
            </section>
          )}
          {tab === "COURSES" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-panel-heading">
                <div>
                  <h2>My courses</h2>
                  <p>
                    Your registered courses and attempt history. IQAS records
                    only the confirmed outcome, not examination marks.
                  </p>
                </div>
              </div>
              {enrollments.length ? (
                enrollments.map((enrollment) => (
                  <article className="card" key={enrollment.id}>
                    <div className="assessor-course-badges">
                      <span>Attempt {enrollment.attemptNumber || 1}</span>
                      {enrollment.source &&
                        enrollment.source !== "STANDARD" && (
                          <span>{label(enrollment.source)}</span>
                        )}
                      <span>
                        {enrollment.status === "PROMOTED"
                          ? "Passed"
                          : enrollment.status === "FAILED"
                            ? "Retest required"
                            : "Pending"}
                      </span>
                    </div>
                    <h3>{enrollment.course.title}</h3>
                    <p>{enrollment.course.description}</p>
                    <p>
                      <strong>
                        {enrollment.course.scheduleType === "TO_BE_ANNOUNCED"
                          ? "Schedule to be announced"
                          : formatAssessorCourseDate(enrollment.course)}
                      </strong>{" "}
                      · {label(enrollment.course.mode)}
                    </p>
                    <p>
                      <strong>Attendance:</strong>{" "}
                      {enrollment.attendanceConfirmed ? "Confirmed" : "Pending"}{" "}
                      · <strong>Result:</strong>{" "}
                      {enrollment.status === "PROMOTED"
                        ? "Passed"
                        : enrollment.status === "FAILED"
                          ? "Retest required"
                          : "Pending"}
                    </p>
                    {isAssessorCourseCompleted(enrollment.course) &&
                      ["PROMOTED", "FAILED"].includes(enrollment.status) && (
                        <div className="assessor-course-stage">
                          <strong>
                            Feedback:{" "}
                            {enrollment.feedbackRequired === false
                              ? "Waived"
                              : enrollment.feedbackSubmission
                                ? "Submitted"
                                : "Pending"}
                          </strong>
                          {enrollment.feedbackRequired !== false &&
                            !enrollment.feedbackSubmission && (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => openFeedback(enrollment)}
                              >
                                Complete feedback
                              </button>
                            )}
                        </div>
                      )}
                    {enrollment.course.meetingLink && (
                      <a
                        className="btn btn-primary btn-sm"
                        href={enrollment.course.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open meeting
                      </a>
                    )}
                  </article>
                ))
              ) : (
                <div className="empty-state">
                  You are not registered in a course yet.
                </div>
              )}
            </section>
          )}
          {tab === "CERTIFICATES" && (
            <section className="assessor-dashboard-panel">
              <div className="assessor-panel-heading">
                <div>
                  <h2>Certificates</h2>
                  <p>
                    Download issued assessor and participation certificates.
                    Induction certificates are retained internally by IQAS.
                  </p>
                </div>
              </div>
              {enrollments.filter(
                (item) => item.course.pathway === "ASSESSOR_TRAINING",
              ).length ? (
                enrollments
                  .filter((item) => item.course.pathway === "ASSESSOR_TRAINING")
                  .map((enrollment) => (
                    <article
                      className="assessor-certificate-card card"
                      key={enrollment.id}
                    >
                      <div>
                        <span>
                          {enrollment.status === "PROMOTED"
                            ? "Passed assessor"
                            : enrollment.status === "FAILED"
                              ? "Participation"
                              : "Outcome pending"}
                        </span>
                        <h3>{enrollment.course.title}</h3>
                        <p>
                          {enrollment.certificate
                            ? `Certificate status: ${enrollment.certificate.reissueRequired ? "Replacement being prepared" : label(enrollment.certificate.status)}`
                            : "The certificate has not been generated yet."}
                        </p>
                      </div>
                      {enrollment.certificate &&
                        (enrollment.certificate.status === "ISSUED" ||
                          enrollment.certificate.hasIssuedRevision) && (
                          <a
                            className="btn btn-primary btn-sm"
                            href={`/api/assessor-programme/certificates/${enrollment.certificate.id}/file`}
                          >
                            <Award size={15} /> Download signed certificate
                          </a>
                        )}
                    </article>
                  ))
              ) : (
                <div className="empty-state">
                  <Award size={30} />
                  <h3>No assessor certificates</h3>
                  <p>
                    Issued certificates will appear here after a course outcome
                    is confirmed and the DSC-signed file is issued.
                  </p>
                </div>
              )}
            </section>
          )}
          {tab === "PROFILE" && (
            <section className="assessor-dashboard-panel">
              <div className="card assessor-self-profile">
                <div className="assessor-self-profile-header">
                  <div>
                    <h2>Verified profile</h2>
                    <p className="text-muted">
                      Edits, including your certificate name, remain pending
                      until an administrator approves them.
                    </p>
                  </div>
                  {!editingProfile && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={startProfileEdit}
                    >
                      Propose changes
                    </button>
                  )}
                </div>
                {data.profileChange && (
                  <div className="assessor-profile-review-notice">
                    <strong>
                      Profile changes: {label(data.profileChange.status)}
                    </strong>
                    {data.profileChange.reviewReason && (
                      <p>{data.profileChange.reviewReason}</p>
                    )}
                  </div>
                )}
                {editingProfile ? (
                  <form onSubmit={saveProfile}>
                    <div className="form-grid">
                      {[
                        ["firstName", "First name"],
                        ["lastName", "Last name"],
                        ["certificateName", "Certificate name"],
                        ["phone", "Phone number"],
                        ["address", "Address"],
                        ["city", "City"],
                        ["state", "State"],
                        ["country", "Country"],
                        ["postalCode", "Postal code"],
                        ["dateOfBirth", "Date of birth", "date"],
                      ].map(([name, text, type = "text"]) => (
                        <label className="form-group" key={name}>
                          <span className="form-label">{text} *</span>
                          <input
                            className="form-input"
                            type={type}
                            required
                            value={profile[name]}
                            onChange={(event) =>
                              setProfile({
                                ...profile,
                                [name]: event.target.value,
                              })
                            }
                          />
                          {name === "certificateName" && (
                            <small>
                              This exact approved name will be printed on future
                              certificates.
                            </small>
                          )}
                        </label>
                      ))}
                    </div>
                    <fieldset className="form-group">
                      <legend className="form-label">
                        Application types *
                      </legend>
                      <div className="checkbox-grid">
                        {TYPES.map(([value, text]) => (
                          <label className="checkbox-option" key={value}>
                            <input
                              type="checkbox"
                              checked={profile.applicationTypes.includes(value)}
                              onChange={(event) =>
                                setProfile({
                                  ...profile,
                                  applicationTypes: event.target.checked
                                    ? [...profile.applicationTypes, value]
                                    : profile.applicationTypes.filter(
                                        (item) => item !== value,
                                      ),
                                })
                              }
                            />
                            <span>{text}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="modal-footer">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setEditingProfile(false)}
                      >
                        Cancel
                      </button>
                      <button
                        className="btn btn-primary"
                        disabled={saving || !profile.applicationTypes.length}
                      >
                        {saving ? <InlineLoader /> : "Submit for verification"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="assessor-profile-details">
                    {[
                      ["Full name", `${data.firstName} ${data.lastName}`],
                      ["Certificate name", data.certificateName],
                      ["Email", data.email],
                      ["Phone", data.phone],
                      [
                        "Date of birth",
                        new Date(data.dateOfBirth).toLocaleDateString(),
                      ],
                      [
                        "Application types",
                        data.applicationTypes.map(typeLabel).join(", "),
                      ],
                      ["Address", data.address],
                      ["City", data.city],
                      ["State", data.state],
                      ["Country", data.country],
                      ["Postal code", data.postalCode],
                    ].map(([name, value]) => (
                      <div key={name}>
                        <span>{name}</span>
                        <strong>{value || "—"}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
      <Modal
        open={Boolean(preCourse)}
        onClose={closePreRegistration}
        title={`${preCourse?.pathway === "INDUCTION" ? "Induction" : "Assessor Training"} Pre-registration`}
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {preForm && (
          <form onSubmit={submitPreRegistration}>
            <div className="modal-body">
              <p className="text-muted">{preCourse.title}</p>
              <div className="form-grid">
                {[
                  ["currentOrganizationName", "Current organisation name"],
                  ["designation", "Designation"],
                  [
                    "relevantExperienceYears",
                    "Relevant experience (years)",
                    "number",
                  ],
                  ["permanentAddress", "Permanent address"],
                  ["state", "State"],
                  ["postalCode", "PIN / postal code"],
                ].map(([name, text, type = "text"]) => (
                  <label className="form-group" key={name}>
                    <span className="form-label">{text} *</span>
                    <input
                      className="form-input"
                      type={type}
                      min={type === "number" ? 0 : undefined}
                      max={type === "number" ? 99 : undefined}
                      step={type === "number" ? "0.5" : undefined}
                      required
                      value={preForm[name]}
                      onChange={(event) =>
                        setPreForm({ ...preForm, [name]: event.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
              <fieldset className="form-group">
                <legend className="form-label">Fields of expertise *</legend>
                <div className="checkbox-grid">
                  {EXPERTISE[preCourse.applicationType].map((value) => (
                    <label className="checkbox-option" key={value}>
                      <input
                        type="checkbox"
                        checked={preForm.expertiseAreas.includes(value)}
                        onChange={(event) =>
                          setPreForm({
                            ...preForm,
                            expertiseAreas: event.target.checked
                              ? [...preForm.expertiseAreas, value]
                              : preForm.expertiseAreas.filter(
                                  (item) => item !== value,
                                ),
                          })
                        }
                      />
                      <span>{value}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="form-grid">
                <label className="form-group">
                  <span className="form-label">
                    Highest qualification certificate{" "}
                    {preForm.existing ? "(upload only to replace)" : "*"}
                  </span>
                  <input
                    className="form-input"
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    required={!preForm.existing}
                    onChange={(event) =>
                      setPreForm({
                        ...preForm,
                        qualification: event.target.files[0] || null,
                      })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">
                    QADXE certificate from AERB (optional)
                  </span>
                  <input
                    className="form-input"
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    onChange={(event) =>
                      setPreForm({
                        ...preForm,
                        qadx: event.target.files[0] || null,
                      })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">
                    CV {preForm.existing ? "(upload only to replace)" : "*"}
                  </span>
                  <input
                    className="form-input"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    required={!preForm.existing}
                    onChange={(event) =>
                      setPreForm({
                        ...preForm,
                        cv: event.target.files[0] || null,
                      })
                    }
                  />
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closePreRegistration}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={saving || !preForm.expertiseAreas.length}
              >
                {saving ? <InlineLoader /> : "Submit for verification"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(paymentItem)}
        onClose={closePayment}
        title="Complete Course Payment"
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {paymentItem && (
          <form onSubmit={submitPayment}>
            <div className="modal-body">
              <PaymentQrPanel
                amount={Math.max(
                  0,
                  Number(
                    paymentItem.paymentAmount ??
                      (payment.currency === "USD"
                        ? paymentItem.course.priceUSD
                        : paymentItem.course.price),
                  ) - Number(paymentItem.paymentReceived || 0),
                )}
                currency={payment.currency}
                paymentMethod={payment.paymentMethod}
                settingsEndpoint="/assessor-programme/payment-settings"
              />
              <div className="form-grid">
                <label className="form-group">
                  <span className="form-label">Currency *</span>
                  <select
                    className="form-input"
                    disabled={Boolean(paymentItem.paymentCurrency)}
                    value={payment.currency}
                    onChange={(event) =>
                      setPayment({ ...payment, currency: event.target.value })
                    }
                  >
                    {(paymentItem.paymentCurrency === "INR" ||
                      Number(paymentItem.course.price) > 0) && (
                      <option value="INR">INR</option>
                    )}
                    {(paymentItem.paymentCurrency === "USD" ||
                      Number(paymentItem.course.priceUSD) > 0) && (
                      <option value="USD">USD</option>
                    )}
                  </select>
                </label>
                <label className="form-group">
                  <span className="form-label">Payment method *</span>
                  <select
                    className="form-input"
                    value={payment.paymentMethod}
                    onChange={(event) =>
                      setPayment({
                        ...payment,
                        paymentMethod: event.target.value,
                      })
                    }
                  >
                    <option value="UPI">UPI / QR</option>
                    <option value="NET_BANKING">Net Banking</option>
                  </select>
                </label>
                <label className="form-group">
                  <span className="form-label">GST number (optional)</span>
                  <input
                    className="form-input"
                    value={payment.gstNumber}
                    onChange={(event) =>
                      setPayment({ ...payment, gstNumber: event.target.value })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">Transaction reference *</span>
                  <input
                    className="form-input"
                    required
                    value={payment.transactionId}
                    onChange={(event) =>
                      setPayment({
                        ...payment,
                        transactionId: event.target.value,
                      })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">Payment proof *</span>
                  <input
                    className="form-input"
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    required
                    onChange={(event) =>
                      setPayment({
                        ...payment,
                        paymentProof: event.target.files[0] || null,
                      })
                    }
                  />
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closePayment}
              >
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? <InlineLoader /> : "Submit payment"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(feedbackItem)}
        onClose={() =>
          !saving && (setFeedbackItem(null), setFeedbackForm(null))
        }
        title="Course feedback"
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {feedbackItem && feedbackForm && (
          <form onSubmit={submitFeedback}>
            <div className="modal-body">
              <p>
                <strong>{feedbackItem.course.title}</strong>
              </p>
              {feedbackForm.form.questions.map((question) => (
                <label className="form-group" key={question.id}>
                  <span className="form-label">
                    {question.prompt}
                    {question.required ? " *" : ""}
                  </span>
                  {question.type === "STAR_RATING" ? (
                    <select
                      className="form-input"
                      required={question.required}
                      value={feedbackAnswers[question.id] || ""}
                      onChange={(event) =>
                        setFeedbackAnswers({
                          ...feedbackAnswers,
                          [question.id]: Number(event.target.value),
                        })
                      }
                    >
                      <option value="">Select rating</option>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <option key={value} value={value}>
                          {value} star{value === 1 ? "" : "s"}
                        </option>
                      ))}
                    </select>
                  ) : question.type === "SINGLE_CHOICE" ? (
                    <select
                      className="form-input"
                      required={question.required}
                      value={feedbackAnswers[question.id] || ""}
                      onChange={(event) =>
                        setFeedbackAnswers({
                          ...feedbackAnswers,
                          [question.id]: event.target.value,
                        })
                      }
                    >
                      <option value="">Choose an option</option>
                      {question.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <textarea
                        className="form-input"
                        required={question.required}
                        value={feedbackAnswers[question.id] || ""}
                        onChange={(event) =>
                          setFeedbackAnswers({
                            ...feedbackAnswers,
                            [question.id]: event.target.value,
                          })
                        }
                      />
                      <small>
                        {
                          String(feedbackAnswers[question.id] || "")
                            .trim()
                            .split(/\s+/)
                            .filter(Boolean).length
                        }
                        /100 words
                      </small>
                    </>
                  )}
                </label>
              ))}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={() => {
                  setFeedbackItem(null);
                  setFeedbackForm(null);
                }}
              >
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? <InlineLoader /> : "Submit feedback"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </main>
  );
}
