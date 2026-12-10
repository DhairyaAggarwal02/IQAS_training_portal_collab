import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import api from "../../api/axios";
import { useSearchParams } from 'react-router-dom';
import LoadError from '../../components/ui/LoadError';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useToast } from "../../components/ui/Toast";
import Loader from "../../components/ui/Loader";
import Modal from "../../components/ui/Modal";
import { prepareTrainingImage } from "../../utils/trainingImage";
import AssessorProgrammeWorkspace from "./AssessorProgrammeWorkspace";
import useActionDialog from "../../components/ui/useActionDialog";
import { formatAssessorCourseInput } from "../../utils/assessorCourse";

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
const human = (v) =>
  String(v || "")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
const typeLabel = (value) =>
  TYPES.find(([key]) => key === value)?.[1] || human(value);
const emptyCourse = () => ({
  pathway: "ASSESSOR_TRAINING",
  applicationType: "TESTING_CALIBRATION",
  scheduleType: "EXACT",
  registrationStatus: "OPEN",
  title: "",
  description: "",
  startTime: "",
  endTime: "",
  registrationDeadline: "",
  timezone: "Asia/Kolkata",
  mode: "ONLINE",
  meetingLink: "",
  location: "",
  capacity: 25,
  price: 0,
  priceUSD: 0,
  status: "PUBLISHED",
  trainerId: "",
  trainerAmount: "",
});
export default function AssessorProgrammeManagement() {
  const [params] = useSearchParams();
  const selectedCourseId = params.get('course') || undefined;
  const [dataScope, setDataScope] = useState(null);
  const requestVersion = useRef(0);
  const [loadError, setLoadError] = useState('');
  const [initialCourse, setInitialCourse] = useState('');
  const [data, setData] = useState();
  const [trainers, setTrainers] = useState([]);
  const [modal, setModal] = useState(null);
  const [course, setCourse] = useState(emptyCourse());
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [materials, setMaterials] = useState([]);
  const [saving, setSaving] = useState(false);
  const [profileModal, setProfileModal] = useState(null);
  const canDiscard = useUnsavedChanges(Boolean(modal) && (JSON.stringify(course) !== initialCourse || Boolean(image) || materials.length > 0));
  const closeCourse = () => { if (!saving && canDiscard()) setModal(null); };
  const toast = useToast();
  const { requestAction, actionDialog } = useActionDialog();
  const openProfile = async account => {
    try {
      const response = await api.get('/assessor-programme/admin', { params: { accountId: account.id } });
      if (!response.data.data.accounts[0]) throw new Error('Account not found');
      setProfileModal(response.data.data.accounts[0]);
    } catch { toast.error('Unable to load the complete profile. Please try again.'); }
  };
  const load = useCallback(
    () => {
      const version = ++requestVersion.current;
      return Promise.all([
        api.get("/assessor-programme/admin", { params: { courseId: selectedCourseId } }),
        api.get("/v1/users/trainers"),
      ])
        .then(([r, t]) => {
          if (version !== requestVersion.current) return;
          setDataScope(selectedCourseId);
          setLoadError('');
          setData(r.data.data);
          setTrainers(t.data.data);
        })
        .catch((e) => {
          if (version !== requestVersion.current) return;
          setLoadError(
            e.response?.data?.message || "Could not load assessor programme.",
          );
        });
    },
    [selectedCourseId],
  );
  useEffect(() => {
    load();
  }, [load]);
  const reviewPreRegistration = async (id, status) => {
    const response = status === "APPROVED" ? { reason: "" } : await requestAction({ title: "Review pre-registration", fields: [{ name: "reason", label: "Reason or requested changes", type: "textarea", required: true }] });
    if (!response) return;
    const reason = response.reason;
    try {
      await api.patch(`/assessor-programme/admin/pre-registrations/${id}/review`, { status, reason });
      toast.success(status === "APPROVED" ? "Pre-registration approved." : "Review saved.");
      await load();
      setProfileModal(null);
    } catch (error) { toast.error(error.response?.data?.message || "Review failed."); }
  };
  const reviewPayment = async (item, status) => {
    const remaining = Math.max(0, Number(item.paymentAmount || 0) - Number(item.paymentReceived || 0));
    const response = await requestAction(status === "FAILED" ? { title: "Reject payment", danger: true, fields: [{ name: "reason", label: "Rejection reason", type: "textarea", required: true }] } : { title: "Approve payment", fields: [{ name: "receivedAmount", label: "Amount received", type: "number", min: 0.01, max: remaining, step: 0.01, required: true, defaultValue: remaining }] });
    if (!response) return;
    const { reason = "", receivedAmount } = response;
    try {
      await api.patch(`/assessor-programme/admin/pre-registrations/${item.id}/payment`, { status, reason, receivedAmount });
      toast.success("Payment review saved."); await load(); setProfileModal(null);
    } catch (error) { toast.error(error.response?.data?.message || "Payment review failed."); }
  };
  const reviewProfileChange = async (request, status) => {
    const response = status === "APPROVED" ? { reason: "" } : await requestAction({ title: "Review profile change", fields: [{ name: "reason", label: "Reason or requested changes", type: "textarea", required: true }] });
    if (!response) return;
    const reason = response.reason;
    try {
      await api.patch(`/assessor-programme/admin/profile-changes/${request.id}/review`, { status, reason });
      toast.success("Profile change review saved.");
      await load();
      setProfileModal(null);
    } catch (error) {
      toast.error(error.response?.data?.message || "Profile review failed.");
    }
  };
  const openCreate = () => {
    setInitialCourse(JSON.stringify(emptyCourse()));
    setCourse(emptyCourse());
    setImage(null);
    setImagePreview("");
    setMaterials([]);
    setModal("create");
  };
  const openEdit = (c) => {
    setInitialCourse(JSON.stringify({ ...c, startTime: formatAssessorCourseInput(c.startTime, c.timezone), endTime: formatAssessorCourseInput(c.endTime, c.timezone), registrationDeadline: formatAssessorCourseInput(c.registrationDeadline, c.timezone), trainerId: c.trainerId || '', trainerAmount: c.trainerAmount ?? '' }));
    setCourse({
      ...c,
      startTime: formatAssessorCourseInput(c.startTime, c.timezone),
      endTime: formatAssessorCourseInput(c.endTime, c.timezone),
      registrationDeadline: formatAssessorCourseInput(c.registrationDeadline, c.timezone),
      trainerId: c.trainerId || "",
      trainerAmount: c.trainerAmount ?? "",
    });
    setImage(null);
    setImagePreview(c.imageUrl || "");
    setMaterials([]);
    setModal(c);
  };
  const chooseImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const prepared = await prepareTrainingImage(file);
      setImage(prepared);
      setImagePreview(URL.createObjectURL(prepared));
    } catch (err) {
      toast.error(err.message);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    if (
      course.scheduleType === "EXACT" &&
      course.registrationDeadline &&
      course.registrationDeadline >= course.startTime
    ) {
      toast.error("Registration deadline must be before the course starts.");
      return;
    }
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(course).forEach(([k, v]) => {
        if (!["materials", "trainer", "_count", "createdBy"].includes(k))
          body.append(k, v ?? "");
      });
      if (image) body.append("image", image);
      materials.forEach((file) => body.append("materials", file));
      if (modal === "create")
        await api.post("/assessor-programme/admin/courses", body);
      else
        await api.patch(`/assessor-programme/admin/courses/${modal.id}`, body);
      toast.success(modal === "create" ? "Course created." : "Course updated.");
      setModal(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save course.");
    } finally {
      setSaving(false);
    }
  };
  if (loadError) return <LoadError message={loadError} onRetry={load}/>;
  if (!data || dataScope !== selectedCourseId) return <Loader />;
  return (
    <div className="assessor-admin-page">
      {actionDialog}
      <div className="page-header assessor-page-header">
        <div>
          <span className="assessor-eyebrow">Special programmes</span>
          <h1>Assessor Programmes</h1>
          <p>
            Manage Assessor Training and Induction through focused work queues,
            course runs, and a single record for each person.
          </p>
        </div>
      </div>
      <AssessorProgrammeWorkspace
        accounts={data.accounts}
        courses={data.courses}
        human={human}
        typeLabel={typeLabel}
        openCreate={openCreate}
        openEdit={openEdit}
        setProfileModal={openProfile}
        load={load}
        toast={toast}
      />
      <Modal
        open={Boolean(profileModal)}
        onClose={() => setProfileModal(null)}
        title="Assessor Programme Profile"
        size="lg"
      >
        <div className="modal-body">
          {profileModal && (
            <>
              <div className="assessor-profile-hero">
                <div className="assessor-profile-avatar">
                  {profileModal.firstName?.[0]}
                  {profileModal.lastName?.[0]}
                </div>
                <div>
                  <h3>
                    {profileModal.firstName} {profileModal.lastName}
                  </h3>
                  <p>{profileModal.email}</p>
                </div>
                <span className="badge">
                  {profileModal.isAssessor
                    ? "Approved Assessor"
                    : "Programme Candidate"}
                </span>
              </div>
              <div className="assessor-profile-details">
                {[
                  ["Phone", profileModal.phone],
                  ["Certificate name", profileModal.certificateName],
                  [
                    "Date of birth",
                    profileModal.dateOfBirth
                      ? new Date(profileModal.dateOfBirth).toLocaleDateString()
                      : "—",
                  ],
                  ["Application types", (profileModal.applicationTypes || []).map(typeLabel).join(", ")],
                  ["Address", profileModal.address],
                  ["City", profileModal.city],
                  ["State", profileModal.state],
                  ["Country", profileModal.country],
                  ["Postal code", profileModal.postalCode],
                  [
                    "Account status",
                    profileModal.isActive ? "Active" : "Inactive",
                  ],
                  [
                    "Registered",
                    profileModal.createdAt
                      ? new Date(profileModal.createdAt).toLocaleString()
                      : "—",
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value || "—"}</strong>
                  </div>
                ))}
              </div>
              {profileModal.profileChange && (
                <div className="assessor-history-card" style={{ marginBottom: 18 }}>
                  <div><strong>Pending profile changes</strong><span>{human(profileModal.profileChange.status)}</span></div>
                  <div className="assessor-profile-details" style={{ marginTop: 12 }}>
                    {Object.entries(profileModal.profileChange.proposedData || {}).map(([key, value]) => (
                      <div key={key}><span>{human(key)}</span><strong>{Array.isArray(value) ? value.map(typeLabel).join(", ") : key === "dateOfBirth" ? new Date(value).toLocaleDateString() : String(value || "—")}</strong></div>
                    ))}
                  </div>
                  {profileModal.profileChange.reviewReason && <p>{profileModal.profileChange.reviewReason}</p>}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => reviewProfileChange(profileModal.profileChange, "APPROVED")}>Approve Changes</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => reviewProfileChange(profileModal.profileChange, "CHANGES_REQUESTED")}>Suggest Changes</button>
                    <button className="btn btn-danger btn-sm" onClick={() => reviewProfileChange(profileModal.profileChange, "REJECTED")}>Reject</button>
                  </div>
                </div>
              )}
              <div className="assessor-profile-history">
                <h3>Programme history</h3>
                {profileModal.applications?.map((application) => (
                  <div className="assessor-history-card" key={application.id}>
                    <div>
                      <strong>{human(application.pathway)}</strong>
                      <span>{human(application.status)}</span>
                    </div>
                    {application.reviewReason && (
                      <p>Admin note: {application.reviewReason}</p>
                    )}
                    {application.reviewedBy && (
                      <p>
                        Reviewed by {application.reviewedBy.firstName}{" "}
                        {application.reviewedBy.lastName}
                      </p>
                    )}
                    {application.enrollments?.map((enrollment) => (
                      <p key={enrollment.id}>
                        <strong>{enrollment.course.title}</strong> ·{" "}
                        {application.pathway === "INDUCTION" && enrollment.status === "PROMOTED"
                          ? "Completed"
                          : human(enrollment.status)}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
              <div className="assessor-profile-history">
                <h3>Course pre-registrations</h3>
                {profileModal.preRegistrations?.length ? profileModal.preRegistrations.map((item) => (
                  <div className="assessor-history-card" key={item.id}>
                    <div><strong>{item.course.title}</strong><span>{human(item.status)}</span></div>
                    <p><strong>Organisation:</strong> {item.currentOrganizationName}</p>
                    <p><strong>Designation:</strong> {item.designation}</p>
                    <p><strong>Expertise:</strong> {item.expertiseAreas?.join(", ") || "No expertise selected"}</p>
                    <p><strong>Relevant experience:</strong> {Number(item.relevantExperienceYears)} years</p>
                    <p><strong>Permanent address:</strong> {item.permanentAddress}, {item.state} {item.postalCode}</p>
                    {item.reviewReason && <p><strong>Review note:</strong> {item.reviewReason}</p>}
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      <a className="btn btn-secondary btn-sm" href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/qualification`}>Qualification</a>
                      <a className="btn btn-secondary btn-sm" href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/cv`}>CV</a>
                      {item.qadxStorageKey && <a className="btn btn-secondary btn-sm" href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/qadx`}>QADXE</a>}
                      {item.paymentProofStorageKey && <a className="btn btn-secondary btn-sm" href={`/api/assessor-programme/admin/pre-registrations/${item.id}/documents/payment`}>Payment proof</a>}
                    </div>
                    {item.status === "SUBMITTED" && <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:10}}><button className="btn btn-primary btn-sm" onClick={()=>reviewPreRegistration(item.id,"APPROVED")}>Accept</button><button className="btn btn-secondary btn-sm" onClick={()=>reviewPreRegistration(item.id,"CHANGES_REQUESTED")}>Suggest Changes</button><button className="btn btn-danger btn-sm" onClick={()=>reviewPreRegistration(item.id,"REJECTED")}>Reject</button></div>}
                    {item.paymentStatus === "PENDING" && <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:10}}><button className="btn btn-primary btn-sm" onClick={()=>reviewPayment(item,"SUCCESS")}>Approve Payment</button><button className="btn btn-danger btn-sm" onClick={()=>reviewPayment(item,"FAILED")}>Reject Payment</button></div>}
                    {item.paymentAmount != null && <p><strong>Payment:</strong> {item.paymentCurrency} {Number(item.paymentReceived || 0).toFixed(2)} received of {Number(item.paymentAmount).toFixed(2)}</p>}
                  </div>
                )) : <p className="text-muted">No course pre-registrations submitted.</p>}
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button
            className="btn btn-secondary"
            onClick={() => setProfileModal(null)}
          >
            Close
          </button>
        </div>
      </Modal>
      <Modal
        open={Boolean(modal)}
        onClose={closeCourse}
        title={
          modal === "create"
            ? "Create Assessor Programme Course"
            : "Edit Assessor Programme Course"
        }
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        <form onSubmit={save}>
          <div className="modal-body">
            <div className="form-grid">
              <label className="form-group">
                <span className="form-label">Programme *</span>
                <select
                  className="form-input"
                  value={course.pathway}
                  onChange={(e) =>
                    setCourse({ ...course, pathway: e.target.value, capacity: e.target.value === "ASSESSOR_TRAINING" ? Math.min(Number(course.capacity) || 25, 25) : course.capacity })
                  }
                >
                  <option value="ASSESSOR_TRAINING">Assessor Training</option>
                  <option value="INDUCTION">Induction Course</option>
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">Application Type *</span>
                <select
                  className="form-input"
                  value={course.applicationType}
                  onChange={(e) =>
                    setCourse({ ...course, applicationType: e.target.value })
                  }
                >
                  {TYPES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">Course title *</span>
                <input
                  className="form-input"
                  required
                  value={course.title}
                  onChange={(e) =>
                    setCourse({ ...course, title: e.target.value })
                  }
                />
              </label>
              <label className="form-group">
                <span className="form-label">Instructor</span>
                <select
                  className="form-input"
                  value={course.trainerId}
                  onChange={(e) =>
                    setCourse({ ...course, trainerId: e.target.value })
                  }
                >
                  <option value="">Not assigned</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.firstName} {t.lastName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">Trainer compensation in INR</span>
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={!course.trainerId}
                  value={course.trainerAmount}
                  onChange={(e) => setCourse({ ...course, trainerAmount: e.target.value })}
                />
                <small>{course.trainerId ? "This becomes payable after the course ends. Enter 0 or leave blank when no payout is required." : "Assign an instructor before recording compensation."}</small>
              </label>
              <label className="form-group">
                <span className="form-label">Schedule *</span>
                <select
                  className="form-input"
                  value={course.scheduleType}
                  onChange={(e) =>
                    setCourse({
                      ...course,
                      scheduleType: e.target.value,
                      ...(e.target.value === "TO_BE_ANNOUNCED"
                        ? {
                            startTime: "",
                            endTime: "",
                            registrationDeadline: "",
                          }
                        : {}),
                    })
                  }
                >
                  <option value="EXACT">Exact date and time</option>
                  <option value="TO_BE_ANNOUNCED">
                    Schedule to be announced
                  </option>
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">Registration *</span>
                <select
                  className="form-input"
                  value={course.registrationStatus}
                  onChange={(e) =>
                    setCourse({ ...course, registrationStatus: e.target.value })
                  }
                >
                  <option value="OPEN">Open</option>
                  <option value="PAUSED">Paused</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </label>
              {course.scheduleType === "EXACT" && (
                <>
                  <label className="form-group">
                    <span className="form-label">Starts *</span>
                    <input
                      className="form-input"
                      type="datetime-local"
                      required
                      value={course.startTime}
                      onChange={(e) =>
                        setCourse({ ...course, startTime: e.target.value })
                      }
                    />
                  </label>
                  <label className="form-group">
                    <span className="form-label">Ends *</span>
                    <input
                      className="form-input"
                      type="datetime-local"
                      required
                      value={course.endTime}
                      onChange={(e) =>
                        setCourse({ ...course, endTime: e.target.value })
                      }
                    />
                  </label>
                  <label className="form-group">
                    <span className="form-label">Registration deadline</span>
                    <input
                      className="form-input"
                      type="datetime-local"
                      value={course.registrationDeadline}
                      onChange={(e) =>
                        setCourse({
                          ...course,
                          registrationDeadline: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="form-group">
                    <span className="form-label">Timezone *</span>
                    <input
                      className="form-input"
                      required
                      value={course.timezone}
                      onChange={(e) =>
                        setCourse({ ...course, timezone: e.target.value })
                      }
                    />
                  </label>
                </>
              )}
              <label className="form-group">
                <span className="form-label">Mode *</span>
                <select
                  className="form-input"
                  value={course.mode}
                  onChange={(e) =>
                    setCourse({ ...course, mode: e.target.value })
                  }
                >
                  <option>ONLINE</option>
                  <option>OFFLINE</option>
                  <option>HYBRID</option>
                </select>
              </label>
              <label className="form-group">
                <span className="form-label">Capacity *</span>
                <input
                  className="form-input"
                  type="number"
                  min="1"
                  max={course.pathway === "ASSESSOR_TRAINING" ? 25 : undefined}
                  required
                  value={course.capacity}
                  onChange={(e) =>
                    setCourse({ ...course, capacity: Number(e.target.value) })
                  }
                />
              </label>
              <label className="form-group">
                <span className="form-label">Price in INR *</span>
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={course.price}
                  onChange={(e) =>
                    setCourse({ ...course, price: e.target.value })
                  }
                />
                <small>Enter 0 to make this course free.</small>
              </label>
              <label className="form-group">
                <span className="form-label">
                  International price in USD
                </span>
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={course.priceUSD}
                  onChange={(e) =>
                    setCourse({ ...course, priceUSD: e.target.value })
                  }
                />
              </label>
              <label className="form-group">
                <span className="form-label">Meeting link</span>
                <input
                  className="form-input"
                  value={course.meetingLink || ""}
                  onChange={(e) =>
                    setCourse({ ...course, meetingLink: e.target.value })
                  }
                />
              </label>
              <label className="form-group">
                <span className="form-label">Location</span>
                <input
                  className="form-input"
                  value={course.location || ""}
                  onChange={(e) =>
                    setCourse({ ...course, location: e.target.value })
                  }
                />
              </label>
            </div>
            <label className="form-group">
              <span className="form-label">Description *</span>
              <textarea
                className="form-input"
                rows="5"
                required
                value={course.description}
                onChange={(e) =>
                  setCourse({ ...course, description: e.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <label className="form-group">
                <span className="form-label">Course image</span>
                <input
                  className="form-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  onChange={chooseImage}
                />
                {imagePreview && (
                  <img
                    src={imagePreview}
                    alt="Course preview"
                    style={{
                      width: "100%",
                      maxHeight: 180,
                      objectFit: "cover",
                      marginTop: 8,
                      borderRadius: 8,
                    }}
                  />
                )}
              </label>
              <label className="form-group">
                <span className="form-label">Training materials</span>
                <input
                  className="form-input"
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"
                  onChange={(e) => setMaterials([...e.target.files])}
                />
                <small>
                  {materials.length
                    ? `${materials.length} new file(s) selected`
                    : "Up to 20 files, including ZIP files."}
                </small>
              </label>
            </div>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeCourse}
              disabled={saving}
            >
              Cancel
            </button>
            <button className="btn btn-primary" disabled={saving}>
              {saving
                ? "Saving…"
                : modal === "create"
                  ? "Create Course"
                  : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
