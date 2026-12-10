import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  Edit2,
  Eye,
  FileText,
  MessageSquarePlus,
  Plus,
  Save,
  SkipForward,
  Trash2,
} from "lucide-react";
import useUnsavedChanges from "../../hooks/useUnsavedChanges";
import LoadError from "../../components/ui/LoadError";
import api from "../../api/axios";
import Loader, { InlineLoader } from "../../components/ui/Loader";
import Modal from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { formatDateTime } from "../../utils/formatters";

const PROGRAMMES = [
  ["NORMAL_TRAINING", "Normal Trainings"],
  ["ASSESSOR_TRAINING", "Assessor Trainings"],
  ["INDUCTION_TRAINING", "Induction Trainings"],
];
const newQuestion = () => ({
  prompt: "",
  type: "SHORT_PARAGRAPH",
  required: true,
  options: ["", ""],
});
const cleanQuestions = (form) =>
  form.questions.map((question) => ({
    ...question,
    options: question.options || ["", ""],
  }));

const responseStatus = (status) =>
  status === "COMPLETED"
    ? "Completed"
    : ["WAIVED", "NOT_REQUIRED"].includes(status)
      ? "Waived"
      : "Pending";
const answerText = (value) =>
  Array.isArray(value)
    ? value.join(", ")
    : value && typeof value === "object"
      ? JSON.stringify(value)
      : String(value ?? "—");

function FeedbackReportWorkspace({ report, onBack, onSelect, onDownload }) {
  const [status, setStatus] = useState("COMPLETED");
  const completed = report.participants.filter(
    (item) => item.status === "COMPLETED",
  );
  const waived = report.participants.filter((item) =>
    ["WAIVED", "NOT_REQUIRED"].includes(item.status),
  );
  const pending = report.participants.filter(
    (item) => !["COMPLETED", "WAIVED", "NOT_REQUIRED"].includes(item.status),
  );
  const groups = [
    ["COMPLETED", "Completed", completed, CheckCircle2],
    ...(waived.length ? [["WAIVED", "Waived", waived, SkipForward]] : []),
    ["PENDING", "Pending", pending, Clock3],
  ];
  const visible = groups.find(([value]) => value === status)?.[2] || [];
  const title = (report.training || report.course).title;
  return (
    <section className="feedback-report-workspace">
      <div className="feedback-report-header">
        <div>
          {onBack && (
            <button
              className="assessor-back-link"
              type="button"
              onClick={onBack}
            >
              <ArrowLeft size={16} /> Back to trainings
            </button>
          )}
          <h2>{title}</h2>
          <p>
            Feedback completion and participant responses for this training.
          </p>
        </div>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={onDownload}
        >
          <Download size={15} /> Export CSV
        </button>
      </div>
      <div
        className="feedback-status-navigation"
        aria-label="Feedback submission status"
      >
        {groups.map(([value, label, items, Icon]) => (
          <button
            type="button"
            key={value}
            className={status === value ? "active" : ""}
            onClick={() => setStatus(value)}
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
      <div className="feedback-record-panel">
        <div className="feedback-record-heading">
          <div>
            <h3>{responseStatus(status)} feedback</h3>
            <p>
              {status === "COMPLETED"
                ? "Open any participant to read their submitted answers."
                : status === "WAIVED"
                  ? "Feedback was formally waived for these participants."
                  : "These participants have not submitted feedback yet."}
            </p>
          </div>
          <span>
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>
        {visible.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Participant</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((participant) => (
                  <tr
                    key={
                      participant.attendeeId ||
                      participant.enrollmentId ||
                      participant.applicationNumber ||
                      participant.email
                    }
                  >
                    <td>
                      <strong>{participant.name}</strong>
                      {participant.applicationNumber && (
                        <div className="text-muted">
                          {participant.applicationNumber}
                        </div>
                      )}
                    </td>
                    <td>{participant.email}</td>
                    <td>
                      <span
                        className={`assessor-state-pill ${participant.status === "COMPLETED" ? "approved" : status === "WAIVED" ? "candidate" : "attention"}`}
                      >
                        {responseStatus(participant.status)}
                      </span>
                    </td>
                    <td>
                      {participant.submittedAt
                        ? new Date(participant.submittedAt).toLocaleString()
                        : "—"}
                    </td>
                    <td>
                      {participant.status === "COMPLETED" ? (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => onSelect(participant)}
                        >
                          <Eye size={14} /> View response
                        </button>
                      ) : (
                        <span className="text-muted">No response</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="assessor-empty">
            <CheckCircle2 size={28} />
            <h3>No {responseStatus(status).toLowerCase()} records</h3>
            <p>There are no participants in this feedback stage.</p>
          </div>
        )}
      </div>
    </section>
  );
}

export default function FeedbackManagement({
  initialTab = "forms",
  initialTrainingId = null,
  embedded = false,
  programmeWorkspace = false,
  responseOnly = false,
  programmeFilter = null,
  specialPathwayFilter = null,
}) {
  const [tab, setTab] = useState(initialTab);
  const [library, setLibrary] = useState({ forms: [], assignments: [] });
  const [selectedId, setSelectedId] = useState(null);
  const [name, setName] = useState("");
  const [questions, setQuestions] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [report, setReport] = useState(null);
  const [selected, setSelected] = useState(null);
  const [responseProgramme, setResponseProgramme] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const [loadError, setLoadError] = useState("");
  const selectedTemplate = library.forms.find((form) => form.id === selectedId);
  const dirty =
    tab === "forms" &&
    Boolean(selectedTemplate) &&
    (name !== selectedTemplate.name ||
      JSON.stringify(questions) !==
        JSON.stringify(cleanQuestions(selectedTemplate)));
  const canDiscard = useUnsavedChanges(dirty);
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      if (initialTrainingId) {
        const response = await api.get(
          `/feedback/trainings/${initialTrainingId}`,
        );
        setReport(response.data.data);
        return;
      }
      if (tab === "forms" && !responseOnly) {
        const response = await api.get("/feedback/templates");
        const next = response.data.data;
        setLibrary(next);
        setSelectedId((current) =>
          current && next.forms.some((form) => form.id === current)
            ? current
            : next.forms[0]?.id || null,
        );
        return;
      }
      const [normal, special] = await Promise.all([
        programmeFilter === "SPECIAL"
          ? Promise.resolve({ data: { data: [] } })
          : api.get("/feedback/trainings"),
        programmeFilter === "NORMAL"
          ? Promise.resolve({ data: { data: [] } })
          : api.get("/feedback/assessor-courses"),
      ]);
      setTrainings([
        ...normal.data.data.map((item) => ({ ...item, kind: "NORMAL" })),
        ...special.data.data.map((item) => ({ ...item, kind: "SPECIAL" })),
      ]);
    } catch (error) {
      setLoadError(
        error.response?.data?.message || "Unable to load feedback management.",
      );
    } finally {
      setLoading(false);
    }
  }, [initialTrainingId, tab, responseOnly, programmeFilter]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const form = library.forms.find((item) => item.id === selectedId);
    if (form) {
      setName(form.name);
      setQuestions(cleanQuestions(form));
    } else {
      setName("");
      setQuestions([]);
    }
  }, [selectedId, library.forms]);
  const update = (index, values) =>
    setQuestions((previous) =>
      previous.map((question, itemIndex) =>
        itemIndex === index ? { ...question, ...values } : question,
      ),
    );
  const move = (index, direction) =>
    setQuestions((previous) => {
      const next = [...previous],
        target = index + direction;
      if (target < 0 || target >= next.length) return previous;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const create = async () => {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const response = await api.post("/feedback/templates", {
        name: newName,
        questions: [
          {
            ...newQuestion(),
            prompt: "Please share your feedback about this training.",
          },
        ],
      });
      toast.success("Feedback form created.");
      setCreateOpen(false);
      setNewName("");
      await load();
      setSelectedId(response.data.data.id);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to create form.");
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/feedback/templates/${selectedId}`, { name, questions });
      toast.success(
        "Feedback form saved. Existing frozen forms were not changed.",
      );
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to save form.");
    } finally {
      setSaving(false);
    }
  };
  const remove = async (form) => {
    if (!window.confirm(`Delete “${form.name}”?`)) return;
    try {
      await api.delete(`/feedback/templates/${form.id}`);
      toast.success("Feedback form deleted.");
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to delete form.");
    }
  };
  const assign = async (programmeType, templateId) => {
    if (!templateId || !canDiscard()) return;
    try {
      await api.put(`/feedback/assignments/${programmeType}`, {
        templateId: Number(templateId),
      });
      toast.success("Training-type assignment updated.");
      load();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Unable to update assignment.",
      );
    }
  };
  const viewReport = async (training) => {
    setReportLoading(true);
    try {
      const response = await api.get(
        training.kind === "SPECIAL"
          ? `/feedback/assessor-courses/${training.id}`
          : `/feedback/trainings/${training.id}`,
      );
      setSelected(null);
      setReport(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load responses.");
    } finally {
      setReportLoading(false);
    }
  };
  const download = async (training) => {
    try {
      const response = await api.get(
        training.kind === "SPECIAL"
          ? `/feedback/assessor-courses/${training.id}/export`
          : `/feedback/trainings/${training.id}/export`,
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(response.data),
        link = document.createElement("a");
      link.href = url;
      link.download = `${training.title.replace(/[^a-z0-9]+/gi, "-")}-feedback.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Unable to export feedback.",
      );
    }
  };
  if (loading) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={load} />;
  const selectedForm = library.forms.find((form) => form.id === selectedId);
  const assignedId = (programmeType) =>
    library.assignments.find((item) => item.programmeType === programmeType)
      ?.templateId || "";
  const scopedTrainings = initialTrainingId
    ? trainings.filter(
        (training) =>
          training.kind === "NORMAL" &&
          String(training.id) === String(initialTrainingId),
      )
    : programmeFilter === "NORMAL"
      ? trainings.filter((training) => training.kind === "NORMAL")
      : programmeFilter === "SPECIAL"
        ? trainings.filter(
            (training) =>
              training.kind === "SPECIAL" &&
              (!specialPathwayFilter ||
                training.pathway === specialPathwayFilter),
          )
        : trainings;
  const visibleTrainings = scopedTrainings.filter(
    (training) =>
      responseProgramme === "ALL" ||
      (responseProgramme === "NORMAL" && training.kind === "NORMAL") ||
      (responseProgramme === "ASSESSOR_TRAINING" &&
        training.kind === "SPECIAL" &&
        training.pathway === "ASSESSOR_TRAINING") ||
      (responseProgramme === "INDUCTION" &&
        training.kind === "SPECIAL" &&
        training.pathway === "INDUCTION"),
  );
  if (tab === "responses") {
    const reportRecord = report && (report.training || report.course);
    const reportTraining = reportRecord && {
      ...reportRecord,
      kind: report.course ? "SPECIAL" : "NORMAL",
    };
    return (
      <div>
        {!embedded && !programmeWorkspace && (
          <div className="page-header">
            <h1 className="page-title">Feedback Forms</h1>
            <p className="page-subtitle">
              Create reusable forms, assign them by training type, and review
              responses
            </p>
          </div>
        )}
        {programmeWorkspace && (
          <div className="workspace-inline-actions">
            <div>
              <strong>
                {programmeFilter === "SPECIAL"
                  ? "Special programme feedback"
                  : "General training feedback"}
              </strong>
              <span>
                Review participant completion and responses for{" "}
                {programmeFilter === "SPECIAL"
                  ? "assessor and induction courses"
                  : "general trainings"}
                .
              </span>
            </div>
          </div>
        )}
        {!embedded && !responseOnly && (
          <div className="tabs" style={{ marginBottom: 20 }}>
            <button
              className="tab"
              onClick={() => {
                setReport(null);
                setSelected(null);
                setTab("forms");
              }}
            >
              Form Library
            </button>
            <button className="tab active">Responses & Status</button>
          </div>
        )}
        {reportLoading ? (
          <Loader />
        ) : report ? (
          <FeedbackReportWorkspace
            report={report}
            onBack={
              initialTrainingId
                ? null
                : () => {
                    setReport(null);
                    setSelected(null);
                  }
            }
            onSelect={setSelected}
            onDownload={() => download(reportTraining)}
          />
        ) : (
          <section className="feedback-training-list">
            <div className="feedback-record-heading">
              <div>
                <h2>Completed trainings</h2>
                <p>
                  Cross-programme feedback overview. Open a training to review
                  completed, waived, and pending records.
                </p>
              </div>
              <span>
                {visibleTrainings.length} training
                {visibleTrainings.length === 1 ? "" : "s"}
              </span>
            </div>
            {!initialTrainingId && !programmeFilter && (
              <div
                className="people-recent-filter feedback-programme-filter"
                aria-label="Filter feedback by programme"
              >
                {[
                  ["ALL", "All programmes"],
                  ["NORMAL", "General Training"],
                  ["ASSESSOR_TRAINING", "Assessor Training"],
                  ["INDUCTION", "Induction"],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={responseProgramme === value ? "active" : ""}
                    onClick={() => setResponseProgramme(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {visibleTrainings.length === 0 ? (
              <div className="assessor-empty">
                <FileText size={28} />
                <h3>No completed trainings</h3>
                <p>Completed training feedback will appear here.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Training</th>
                      <th>Programme</th>
                      <th>Resolved</th>
                      <th>Pending</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTrainings.map((training) => (
                      <tr key={`${training.kind}-${training.id}`}>
                        <td>
                          <strong>{training.title}</strong>
                          <div className="text-muted">
                            {formatDateTime(
                              training.endTime,
                              training.timezone,
                            )}
                          </div>
                        </td>
                        <td>
                          {training.kind === "NORMAL"
                            ? "Normal Training"
                            : training.pathway === "INDUCTION"
                              ? "Induction"
                              : "Assessor Training"}
                        </td>
                        <td>
                          <span className="assessor-state-pill approved">
                            {training.completed} of {training.total}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`assessor-state-pill ${training.pending ? "attention" : "approved"}`}
                          >
                            {training.pending}
                          </span>
                        </td>
                        <td>
                          <div className="feedback-table-actions">
                            <button
                              className="btn btn-primary btn-sm"
                              type="button"
                              onClick={() => viewReport(training)}
                            >
                              <Eye size={14} /> Review feedback
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => download(training)}
                            >
                              <Download size={14} /> CSV
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        <Modal
          open={Boolean(selected)}
          onClose={() => setSelected(null)}
          title={
            selected
              ? `${selected.name} — Feedback response`
              : "Feedback response"
          }
          size="xl"
          closeOnBackdrop={false}
          closeOnEscape={false}
        >
          {selected && (
            <>
              <div className="modal-body feedback-response-modal">
                <div className="feedback-response-person">
                  <div>
                    <span>Participant</span>
                    <strong>{selected.name}</strong>
                    <small>{selected.email}</small>
                  </div>
                  <div>
                    <span>Submitted</span>
                    <strong>
                      {selected.submittedAt
                        ? new Date(selected.submittedAt).toLocaleString()
                        : "Recorded response"}
                    </strong>
                  </div>
                </div>
                <div className="feedback-response-answers">
                  {selected.legacy
                    ? selected.answers.map((answer, index) => (
                        <article key={index}>
                          <span>Question {index + 1}</span>
                          <h4>{answer.label}</h4>
                          <p>{answerText(answer.value)}</p>
                        </article>
                      ))
                    : report.questions.map((question, index) => {
                        const answer = selected.answers.find(
                          (item) => item.questionId === question.id,
                        );
                        return (
                          <article key={question.id}>
                            <span>Question {index + 1}</span>
                            <h4>{question.prompt}</h4>
                            <p>
                              {answer
                                ? answerText(answer.value)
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
                  onClick={() => setSelected(null)}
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
  return (
    <div>
      {!embedded && !programmeWorkspace && (
        <div className="page-header">
          <h1 className="page-title">Feedback Forms</h1>
          <p className="page-subtitle">
            Create reusable forms, assign them by training type, and review
            responses
          </p>
        </div>
      )}
      {programmeWorkspace && (
        <div className="workspace-inline-actions">
          <div>
            <strong>
              {programmeFilter === "SPECIAL"
                ? "Special programme feedback"
                : "General training feedback"}
            </strong>
            <span>
              Review participant completion and responses for{" "}
              {programmeFilter === "SPECIAL"
                ? "assessor and induction courses"
                : "general trainings"}
              .
            </span>
          </div>
        </div>
      )}
      {!embedded && !responseOnly && (
        <div className="tabs" style={{ marginBottom: 20 }}>
          <button
            className={`tab ${tab === "forms" ? "active" : ""}`}
            onClick={() => setTab("forms")}
          >
            Form Library
          </button>
          <button
            className={`tab ${tab === "responses" ? "active" : ""}`}
            onClick={() => {
              if (canDiscard()) setTab("responses");
            }}
          >
            Responses & Status
          </button>
        </div>
      )}
      {tab === "forms" ? (
        <>
          <section className="feedback-assignment-grid">
            {PROGRAMMES.map(([value, label]) => (
              <div className="card" key={value}>
                <div className="feedback-assignment-icon">
                  <FileText size={20} />
                </div>
                <div>
                  <h3>{label}</h3>
                  <p>Default form for future {label.toLowerCase()}</p>
                </div>
                <select
                  className="form-input"
                  value={assignedId(value)}
                  onChange={(event) => assign(value, event.target.value)}
                >
                  <option value="">Select feedback form</option>
                  {library.forms.map((form) => (
                    <option key={form.id} value={form.id}>
                      {form.name} (v{form.version})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </section>
          <section className="feedback-library-layout">
            <aside className="card feedback-form-list">
              <div className="feedback-form-list-header">
                <div>
                  <h2>Form Library</h2>
                  <small>
                    {library.forms.length} form
                    {library.forms.length === 1 ? "" : "s"}
                  </small>
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (canDiscard()) setCreateOpen(true);
                  }}
                >
                  <Plus size={14} /> New Form
                </button>
              </div>
              {library.forms.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-title">No feedback forms</div>
                </div>
              ) : (
                library.forms.map((form) => (
                  <button
                    key={form.id}
                    className={`feedback-form-list-item ${selectedId === form.id ? "active" : ""}`}
                    onClick={() => {
                      if (form.id === selectedId || canDiscard())
                        setSelectedId(form.id);
                    }}
                  >
                    <span>
                      <strong>{form.name}</strong>
                      <small>
                        {form.questions.length} questions · Version{" "}
                        {form.version}
                      </small>
                    </span>
                    <Edit2 size={15} />
                  </button>
                ))
              )}
            </aside>
            <section className="card feedback-builder">
              {selectedForm ? (
                <>
                  <div className="feedback-builder-header">
                    <div className="form-group">
                      <label className="form-label">Form name</label>
                      <input
                        className="form-input"
                        maxLength="160"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => remove(selectedForm)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                      <button
                        className="btn btn-primary"
                        onClick={save}
                        disabled={saving}
                      >
                        {saving ? (
                          <InlineLoader />
                        ) : (
                          <>
                            <Save size={16} /> Save Form
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="feedback-freeze-note">
                    Version {selectedForm.version}. Changes affect future forms
                    only; forms already opened for a training remain unchanged.
                  </p>
                  {questions.map((question, index) => (
                    <div
                      key={question.id || `new-${index}`}
                      className="feedback-question-card"
                    >
                      <div className="feedback-question-grid">
                        <div className="form-group">
                          <label className="form-label">
                            Question {index + 1}
                          </label>
                          <input
                            className="form-input"
                            maxLength={500}
                            value={question.prompt}
                            onChange={(event) =>
                              update(index, { prompt: event.target.value })
                            }
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Answer type</label>
                          <select
                            className="form-input"
                            value={question.type}
                            onChange={(event) =>
                              update(index, { type: event.target.value })
                            }
                          >
                            <option value="SHORT_PARAGRAPH">
                              Short paragraph
                            </option>
                            <option value="SINGLE_CHOICE">Single choice</option>
                            <option value="STAR_RATING">Star rating</option>
                          </select>
                        </div>
                        <div className="feedback-question-actions">
                          <button
                            className="btn-icon"
                            onClick={() => move(index, -1)}
                            disabled={!index}
                          >
                            <ChevronUp size={17} />
                          </button>
                          <button
                            className="btn-icon"
                            onClick={() => move(index, 1)}
                            disabled={index === questions.length - 1}
                          >
                            <ChevronDown size={17} />
                          </button>
                          <button
                            className="btn-icon"
                            onClick={() =>
                              setQuestions((previous) =>
                                previous.filter(
                                  (_, itemIndex) => itemIndex !== index,
                                ),
                              )
                            }
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                      <label className="feedback-required">
                        <input
                          type="checkbox"
                          checked={question.required}
                          onChange={(event) =>
                            update(index, { required: event.target.checked })
                          }
                        />{" "}
                        Required question
                      </label>
                      {question.type === "SHORT_PARAGRAPH" && (
                        <small>
                          Participant answers are limited to 100 words.
                        </small>
                      )}
                      {question.type === "SINGLE_CHOICE" && (
                        <div className="feedback-choices">
                          <span className="form-label">Choices</span>
                          {question.options.map((option, optionIndex) => (
                            <div key={optionIndex}>
                              <input
                                className="form-input"
                                maxLength={200}
                                value={option}
                                onChange={(event) =>
                                  update(index, {
                                    options: question.options.map(
                                      (item, itemIndex) =>
                                        itemIndex === optionIndex
                                          ? event.target.value
                                          : item,
                                    ),
                                  })
                                }
                              />
                              <button
                                className="btn-icon"
                                onClick={() =>
                                  update(index, {
                                    options: question.options.filter(
                                      (_, itemIndex) =>
                                        itemIndex !== optionIndex,
                                    ),
                                  })
                                }
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          ))}
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              update(index, {
                                options: [...question.options, ""],
                              })
                            }
                          >
                            <Plus size={14} /> Add Choice
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  <button
                    className="btn btn-secondary"
                    onClick={() =>
                      setQuestions((previous) => [...previous, newQuestion()])
                    }
                  >
                    <MessageSquarePlus size={16} /> Add Question
                  </button>
                </>
              ) : (
                <div className="empty-state">
                  <div className="empty-title">
                    Select or create a feedback form
                  </div>
                </div>
              )}
            </section>
          </section>
        </>
      ) : (
        <section className="card">
          <h2 className="section-title">Completed trainings</h2>
          {visibleTrainings.length === 0 ? (
            <div className="empty-state">
              <div className="empty-title">No completed trainings</div>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Training</th>
                    <th>Programme</th>
                    <th>Completed</th>
                    <th>Pending</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTrainings.map((training) => (
                    <tr key={`${training.kind}-${training.id}`}>
                      <td>
                        <strong>{training.title}</strong>
                        <div className="text-muted">
                          {formatDateTime(training.endTime, training.timezone)}
                        </div>
                      </td>
                      <td>
                        {training.kind === "NORMAL"
                          ? "Normal Training"
                          : training.pathway === "INDUCTION"
                            ? "Induction"
                            : "Assessor Training"}
                      </td>
                      <td>
                        <span className="badge badge-approved">
                          {training.completed} / {training.total}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${training.pending ? "badge-pending" : "badge-approved"}`}
                        >
                          {training.pending}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => viewReport(training)}
                          >
                            <Eye size={14} /> View
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => download(training)}
                          >
                            <Download size={14} /> CSV
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Create Feedback Form"
      >
        <div className="modal-body">
          <label className="form-group">
            <span className="form-label">Form name</span>
            <input
              className="form-input"
              autoFocus
              maxLength="160"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Example: Assessor course feedback"
            />
          </label>
          <p className="text-muted">
            The new form starts with one paragraph question. You can add and
            rearrange questions after creating it.
          </p>
        </div>
        <div className="modal-footer">
          <button
            className="btn btn-secondary"
            onClick={() => setCreateOpen(false)}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={saving || !newName.trim()}
            onClick={create}
          >
            {saving ? <InlineLoader /> : "Create Form"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
