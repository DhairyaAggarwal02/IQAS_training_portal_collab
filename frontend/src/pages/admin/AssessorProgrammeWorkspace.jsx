import { useMemo } from "react";
import useQueryState from "../../hooks/useQueryState";
import {
  Award,
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  LayoutDashboard,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
} from "lucide-react";
import DataToolbar from "../../components/ui/DataToolbar";
import NotificationCountBadge from "../../components/ui/NotificationCountBadge";
import AssessorParticipantWorkflow from "./AssessorParticipantWorkflow";
import AssessorCourseWorkspace from "./AssessorCourseWorkspace";
import { formatAssessorCourseDate } from "../../utils/assessorCourse";

const NAVIGATION = [
  [
    "OVERVIEW",
    "Overview",
    "Programme status and next actions",
    LayoutDashboard,
    "indigo",
  ],
  [
    "ACCOUNTS",
    "Accounts & Eligibility",
    "Account approval and profile verification",
    UserCheck,
    "emerald",
  ],
  ["COURSES", "Courses", "Create and manage each course run", BookOpen, "cyan"],
  [
    "PRE_REGISTRATIONS",
    "Pre-registration",
    "Open a course to review eligibility",
    ClipboardCheck,
    "amber",
  ],
  [
    "PAYMENTS",
    "Payments",
    "Open a course to review payments",
    CreditCard,
    "indigo",
  ],
  [
    "RESULTS",
    "Results",
    "Open a course to record outcomes",
    FileCheck2,
    "amber",
  ],
  [
    "RETESTS",
    "Retests",
    "Assign replacement course attempts",
    RotateCcw,
    "amber",
  ],
  [
    "FEEDBACK",
    "Feedback",
    "Review completion or waive feedback",
    MessageSquare,
    "indigo",
  ],
  [
    "CERTIFICATES",
    "Certificates",
    "Manage unsigned and signed records",
    Award,
    "cyan",
  ],
];

const PROGRAMMES = [
  ["ALL", "All programmes"],
  ["ASSESSOR_TRAINING", "Assessor Training"],
  ["INDUCTION", "Induction"],
];

const pathwayMatches = (pathway, filter) =>
  filter === "ALL" || pathway === filter;
const finalResult = (enrollment) =>
  ["PROMOTED", "FAILED"].includes(enrollment.status);

export default function AssessorProgrammeWorkspace({
  accounts,
  courses,
  human,
  typeLabel,
  openCreate,
  openEdit,
  setProfileModal,
  load,
  toast,
}) {
  const queryState = useQueryState();
  const [view, setView] = queryState("view", "OVERVIEW");
  const [programme, setProgramme] = queryState("programme", "ALL");
  const [courseId, setSelectedCourseId] = queryState("course", null);
  const selectedCourseId = Number(courseId) || null;
  const [selectedCourseSection, setSelectedCourseSection] = queryState(
    "section",
    "OVERVIEW",
  );
  const [queueStage, setQueueStage] = queryState("queue", "ACCOUNTS");
  const [search, setSearch] = queryState("search", "");
  const [typeFilter, setTypeFilter] = queryState("type", "ALL");
  const [statusFilter, setStatusFilter] = queryState("status", "ALL");
  const [sort, setSort] = queryState("sort", "RECENT");

  const applications = useMemo(
    () =>
      accounts.flatMap((account) =>
        (account.applications || []).map((application) => ({
          ...application,
          account,
        })),
      ),
    [accounts],
  );
  const preRegistrations = useMemo(
    () =>
      accounts.flatMap((account) =>
        (account.preRegistrations || []).map((item) => ({ ...item, account })),
      ),
    [accounts],
  );
  const enrollments = useMemo(
    () =>
      applications.flatMap((application) =>
        (application.enrollments || []).map((item) => ({
          ...item,
          course:
            courses.find((course) => course.id === item.courseId) ||
            item.course,
          account: application.account,
          application,
        })),
      ),
    [applications, courses],
  );
  const retestedEnrollmentIds = useMemo(
    () =>
      new Set(
        enrollments.map((item) => item.previousEnrollmentId).filter(Boolean),
      ),
    [enrollments],
  );
  const profileChanges = accounts.filter(
    (account) => account.profileChange?.status === "PENDING",
  );
  const filteredApplications = applications.filter((item) =>
    pathwayMatches(item.pathway, programme),
  );
  const filteredPreRegistrations = preRegistrations.filter((item) =>
    pathwayMatches(item.course.pathway, programme),
  );
  const filteredEnrollments = enrollments.filter((item) =>
    pathwayMatches(item.course.pathway, programme),
  );
  const filteredCourses = courses.filter((course) =>
    pathwayMatches(course.pathway, programme),
  );
  const feedbackReady = (item) =>
    item.feedbackRequired === false || Boolean(item.feedbackSubmission);
  const attention = {
    applications: filteredApplications.filter(
      (item) => item.status === "PENDING_REVIEW",
    ).length,
    registrations: filteredPreRegistrations.filter(
      (item) => item.status === "SUBMITTED",
    ).length,
    payments: filteredPreRegistrations.filter(
      (item) => item.paymentStatus === "PENDING",
    ).length,
    profiles: profileChanges.filter(
      (account) =>
        programme === "ALL" ||
        account.applications.some((item) => item.pathway === programme),
    ).length,
    results: filteredEnrollments.filter(
      (item) => item.course.scheduleState === "COMPLETED" && !finalResult(item),
    ).length,
    retests: filteredEnrollments.filter(
      (item) =>
        item.workflow?.retestPending ??
        (item.status === "FAILED" && !retestedEnrollmentIds.has(item.id)),
    ).length,
    feedback: filteredEnrollments.filter(
      (item) =>
        finalResult(item) &&
        item.feedbackRequired !== false &&
        !item.feedbackSubmission,
    ).length,
    certificates: filteredEnrollments.filter(
      (item) =>
        item.workflow?.certificatePending ??
        (finalResult(item) && feedbackReady(item) && !item.certificate),
    ).length,
  };
  const attentionTotal = Object.values(attention).reduce(
    (sum, value) => sum + value,
    0,
  );
  const navigationAttention = {
    ACCOUNTS: attention.applications + attention.profiles,
    PRE_REGISTRATIONS: attention.registrations,
    PAYMENTS: attention.payments,
    RESULTS: attention.results,
    RETESTS: attention.retests,
    FEEDBACK: attention.feedback,
    CERTIFICATES: attention.certificates,
  };
  const selectedCourse = courses.find(
    (course) => course.id === selectedCourseId,
  );

  const clear = () => {
    setSearch("");
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setSort("RECENT");
  };
  const changeView = (next) => {
    setView(next);
    setSelectedCourseId(null);
    clear();
  };
  const openQueue = (stage) => {
    if (["ACCOUNTS", "PROFILE_CHANGES"].includes(stage)) {
      setQueueStage(stage);
      changeView("ACCOUNTS");
      return;
    }
    changeView(stage);
  };
  const openCourse = (courseId, initialSection = "OVERVIEW") => {
    setSelectedCourseSection(initialSection);
    setSelectedCourseId(courseId);
  };

  const visibleCourses = filteredCourses
    .filter((course) => {
      const query = search.trim().toLowerCase();
      return (
        (!query ||
          `${course.title} ${course.description} ${course.trainer?.firstName || ""} ${course.trainer?.lastName || ""}`
            .toLowerCase()
            .includes(query)) &&
        (typeFilter === "ALL" || course.applicationType === typeFilter) &&
        (statusFilter === "ALL" ||
          course.status === statusFilter ||
          course.scheduleState === statusFilter)
      );
    })
    .sort((first, second) =>
      sort === "NAME"
        ? first.title.localeCompare(second.title)
        : new Date(second.createdAt) - new Date(first.createdAt),
    );

  const courseMetrics = (course) => {
    const registrations = preRegistrations.filter(
      (item) => item.courseId === course.id,
    );
    const participants = enrollments.filter(
      (item) => item.courseId === course.id,
    );
    const resultRecords = participants.filter(finalResult);
    return {
      registrationPending: registrations.filter(
        (item) => item.status === "SUBMITTED",
      ).length,
      payments: registrations.filter((item) => item.paymentStatus === "PENDING")
        .length,
      participants: participants.length,
      resultsPending:
        course.scheduleState === "COMPLETED"
          ? participants.filter((item) => !finalResult(item)).length
          : 0,
      retests: participants.filter(
        (item) =>
          item.workflow?.retestPending ??
          (item.status === "FAILED" && !retestedEnrollmentIds.has(item.id)),
      ).length,
      feedbackPending: resultRecords.filter(
        (item) => item.feedbackRequired !== false && !item.feedbackSubmission,
      ).length,
      certificatesPending: resultRecords.filter(
        (item) =>
          item.workflow?.certificatePending ??
          (feedbackReady(item) && !item.certificate),
      ).length,
    };
  };

  const stageCopy = {
    PRE_REGISTRATIONS: [
      "Pre-registration by course",
      "Choose a course to review professional evidence and course eligibility.",
      "registrationPending",
      "awaiting review",
    ],
    PAYMENTS: [
      "Payments by course",
      "Choose a course to review submitted payment evidence.",
      "payments",
      "awaiting review",
    ],
    RESULTS: [
      "Results by course",
      "Choose a completed course to record pass or retest-required outcomes.",
      "resultsPending",
      "awaiting result",
    ],
    RETESTS: [
      "Retests by original course",
      "Choose the original course to assign free replacement attempts.",
      "retests",
      "retest required",
    ],
    FEEDBACK: [
      "Feedback by course",
      "Choose a course to review responses or formally waive the requirement.",
      "feedbackPending",
      "pending feedback",
    ],
    CERTIFICATES: [
      "Certificates by course",
      "Choose a course to prepare unsigned PDFs, upload signed copies, and issue eligible records.",
      "certificatesPending",
      "requiring preparation",
    ],
  };

  if (selectedCourse)
    return (
      <AssessorCourseWorkspace
        initialSection={selectedCourseSection}
        course={selectedCourse}
        accounts={accounts}
        courses={courses}
        human={human}
        typeLabel={typeLabel}
        onBack={() => setSelectedCourseId(null)}
        onEdit={openEdit}
        setProfileModal={setProfileModal}
        load={load}
        toast={toast}
      />
    );

  const renderCourseList = (stage) => {
    const [title, description, attentionKey, attentionLabel] = stageCopy[
      stage
    ] || [
      "Course Runs",
      "Open a course to manage its complete workflow.",
      null,
      "open",
    ];
    return (
      <section className="assessor-content-panel">
        <div className="assessor-content-heading">
          <div>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          {stage === "COURSES" && (
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={openCreate}
            >
              <Plus size={15} /> Create course
            </button>
          )}
        </div>
        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder="Search title, description, or instructor"
          sort={sort}
          onSortChange={setSort}
          sortOptions={[
            { value: "RECENT", label: "Recently added" },
            { value: "NAME", label: "Title A–Z" },
          ]}
          onClear={clear}
          resultCount={visibleCourses.length}
          totalCount={filteredCourses.length}
        >
          <select
            className="form-input data-toolbar-select"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filter by application type"
          >
            <option value="ALL">All application types</option>
            {[...new Set(courses.map((course) => course.applicationType))].map(
              (value) => (
                <option value={value} key={value}>
                  {typeLabel(value)}
                </option>
              ),
            )}
          </select>
          <select
            className="form-input data-toolbar-select"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="ALL">All statuses</option>
            {[
              "TO_BE_ANNOUNCED",
              "UPCOMING",
              "ONGOING",
              "COMPLETED",
              "CANCELLED",
            ].map((value) => (
              <option value={value} key={value}>
                {human(value)}
              </option>
            ))}
          </select>
        </DataToolbar>
        {visibleCourses.length ? (
          <div className="table-wrap assessor-table">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Programme</th>
                  <th>Schedule</th>
                  <th>Participants</th>
                  <th>{stage === "COURSES" ? "Attention" : "Stage status"}</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleCourses.map((course) => {
                  const metrics = courseMetrics(course);
                  const openCount =
                    stage === "COURSES"
                      ? metrics.registrationPending +
                        metrics.payments +
                        metrics.resultsPending +
                        metrics.feedbackPending +
                        metrics.certificatesPending
                      : metrics[attentionKey] || 0;
                  return (
                    <tr
                      key={course.id}
                      className="assessor-course-row"
                      onClick={() =>
                        openCourse(
                          course.id,
                          stage === "COURSES" ? "OVERVIEW" : stage,
                        )
                      }
                    >
                      <td>
                        <button className="assessor-course-link" type="button">
                          <strong>{course.title}</strong>
                          <small>{typeLabel(course.applicationType)}</small>
                        </button>
                      </td>
                      <td>
                        {course.pathway === "INDUCTION"
                          ? "Induction"
                          : "Assessor Training"}
                      </td>
                      <td>
                        {course.scheduleType === "TO_BE_ANNOUNCED"
                          ? "To be announced"
                          : formatAssessorCourseDate(course)}
                      </td>
                      <td>
                        {metrics.participants}/{course.capacity}
                      </td>
                      <td>
                        <span
                          className={`assessor-state-pill ${openCount ? "attention" : "ready"}`}
                        >
                          {openCount
                            ? `${openCount} ${stage === "COURSES" ? "open" : attentionLabel}`
                            : "Up to date"}
                        </span>
                      </td>
                      <td>{human(course.scheduleState)}</td>
                      <td>
                        <div className="assessor-workflow-actions">
                          <button
                            className="btn btn-primary btn-sm"
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openCourse(
                                course.id,
                                stage === "COURSES" ? "OVERVIEW" : stage,
                              );
                            }}
                          >
                            {stage === "COURSES"
                              ? "Manage"
                              : `Open ${NAVIGATION.find(([value]) => value === stage)?.[1]}`}
                          </button>
                          {stage === "COURSES" && (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                openEdit(course);
                              }}
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="assessor-empty">
            <Search size={28} />
            <h3>No course runs found</h3>
            <p>Try adjusting the programme or filters.</p>
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      <div className="assessor-section-grid assessor-primary-navigation assessor-programme-navigation">
        {NAVIGATION.map(([value, label, description, Icon, tone]) => (
          <button
            key={value}
            className={`assessor-section-card ${tone} ${view === value ? "active" : ""}`}
            type="button"
            onClick={() => changeView(value)}
            aria-pressed={view === value}
          >
            <span className="assessor-section-icon">
              <Icon size={22} />
            </span>
            <span className="assessor-section-copy">
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
            <NotificationCountBadge count={navigationAttention[value]} />
          </button>
        ))}
      </div>

      <div
        className="assessor-programme-filter"
        aria-label="Filter by programme"
      >
        {PROGRAMMES.map(([value, label]) => (
          <button
            type="button"
            key={value}
            className={programme === value ? "active" : ""}
            onClick={() => {
              setProgramme(value);
              setSelectedCourseId(null);
              clear();
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "OVERVIEW" && (
        <section className="assessor-content-panel">
          <div className="assessor-content-heading">
            <div>
              <h2>Requires attention</h2>
              <p>
                Open the relevant course queue and complete one type of work at
                a time.
              </p>
            </div>
            <span>{attentionTotal} open</span>
          </div>
          <div className="assessor-attention-grid">
            {[
              [
                "ACCOUNTS",
                "Eligibility applications",
                attention.applications,
                UserCheck,
              ],
              [
                "PROFILE_CHANGES",
                "Profile change requests",
                attention.profiles,
                UserCheck,
              ],
              [
                "PRE_REGISTRATIONS",
                "Pre-registration reviews",
                attention.registrations,
                ClipboardCheck,
              ],
              ["PAYMENTS", "Payment reviews", attention.payments, CreditCard],
              ["RESULTS", "Course outcomes", attention.results, FileCheck2],
              ["RETESTS", "Retests to assign", attention.retests, RotateCcw],
              [
                "FEEDBACK",
                "Feedback pending",
                attention.feedback,
                MessageSquare,
              ],
              [
                "CERTIFICATES",
                "Certificates to prepare",
                attention.certificates,
                Award,
              ],
            ].map(([stage, label, count, Icon]) => (
              <button
                type="button"
                key={stage}
                className={count ? "has-work" : ""}
                onClick={() => openQueue(stage)}
              >
                <Icon size={20} />
                <span>
                  <strong>{count}</strong>
                  <small>{label}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        </section>
      )}

      {view === "ACCOUNTS" && (
        <section className="assessor-content-panel">
          <div className="assessor-content-heading">
            <div>
              <h2>Accounts & Eligibility</h2>
              <p>
                Review programme accounts and profile changes before course
                registration.
              </p>
            </div>
            <span>
              {attention.applications + attention.profiles} requiring attention
            </span>
          </div>
          <AssessorParticipantWorkflow
            key={`${programme}-${queueStage}`}
            mode="queue"
            initialStage={queueStage}
            allowedStages={["ACCOUNTS", "PROFILE_CHANGES"]}
            pathway={programme}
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
        </section>
      )}

      {[
        "COURSES",
        "PRE_REGISTRATIONS",
        "PAYMENTS",
        "RESULTS",
        "RETESTS",
        "FEEDBACK",
        "CERTIFICATES",
      ].includes(view) && renderCourseList(view)}
    </>
  );
}
