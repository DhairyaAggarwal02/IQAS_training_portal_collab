import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, Edit2, FileCheck2, GraduationCap, MailQuestion, MapPin, Video, XCircle } from 'lucide-react';
import api from '../../api/axios';
import Badge from '../../components/ui/Badge';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';

function TrainerProgress({ status, scheduleReady = true, deliveryLabel = 'Training' }) {
  const completed = status === 'COMPLETED';
  const active = status === 'ONGOING';
  const steps = [['Assigned', true], ['Scheduled', scheduleReady], [deliveryLabel, completed]];
  const current = completed ? 2 : scheduleReady ? 2 : 1;
  const [selected, setSelected] = useState(current);
  const messages = [
    'You accepted this assignment and it is active in your workspace.',
    scheduleReady ? 'The delivery schedule has been confirmed.' : 'Waiting for IQAS to confirm the course schedule.',
    completed ? 'Delivery is complete.' : active ? 'The programme is currently in progress.' : 'Review the delivery details before the programme begins.',
  ];
  return <div className="trainer-progress"><div>{steps.map(([name, done], index) => <button type="button" key={name} className={`${done ? 'complete' : ''} ${index === current ? 'current' : ''}`} onClick={() => setSelected(index)}><span>{done ? '✓' : index + 1}</span><small>{name}</small></button>)}</div><p><strong>{steps[selected][0]}:</strong> {messages[selected]}</p></div>;
}

export default function TrainerTrainings() {
  const [trainings, setTrainings] = useState([]);
  const [assessorCourses, setAssessorCourses] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [responding, setResponding] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [termsTarget, setTermsTarget] = useState(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const toast = useToast();

  const loadTrainings = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/v1/trainings/trainer'),
      api.get('/v1/trainings/trainer/invitations'),
      api.get('/assessor-programme/trainer/courses'),
    ])
      .then(([trainingResponse, invitationResponse, assessorResponse]) => {
        setTrainings(trainingResponse.data.data);
        setInvitations(invitationResponse.data.data);
        setAssessorCourses(assessorResponse.data.data);
      })
      .catch(error => toast.error(error.response?.data?.message || 'Failed to load trainings.'))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => { loadTrainings(); }, [loadTrainings]);

  const visibleTrainings = useMemo(() => {
    const query = search.trim().toLowerCase();
    return trainings.filter(training => (
      (!query || training.title?.toLowerCase().includes(query))
      && (statusFilter === 'ALL' || training.status === statusFilter)
    ));
  }, [trainings, search, statusFilter]);

  const visibleAssessorCourses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return assessorCourses.filter(course => {
      const programme = course.pathway === 'ASSESSOR_TRAINING' ? 'assessor training' : 'induction';
      const displayStatus = course.status === 'CANCELLED' ? 'CANCELLED' : course.scheduleState;
      return (!query || course.title?.toLowerCase().includes(query) || programme.includes(query))
        && (statusFilter === 'ALL' || displayStatus === statusFilter);
    });
  }, [assessorCourses, search, statusFilter]);

  const totalAssignments = trainings.length + assessorCourses.length;
  const visibleAssignments = visibleTrainings.length + visibleAssessorCourses.length;

  const respond = async (invitation, accepted, reason = '') => {
    setResponding(invitation.id);
    try {
      await api.patch(`/v1/trainings/trainer/invitations/${invitation.id}/respond`, {
        accepted,
        reason: reason.trim() || undefined,
        termsAccepted: accepted ? termsAccepted : undefined,
        termsVersion: accepted ? invitation.acceptanceTerms?.version : undefined,
      });
      toast.success(accepted ? 'Training assignment accepted.' : 'Training assignment rejected.');
      setRejectTarget(null);
      setTermsTarget(null);
      setTermsAccepted(false);
      setRejectionReason('');
      loadTrainings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to respond to the assignment request.');
    } finally {
      setResponding(null);
    }
  };

  const openEditor = (training) => {
    if (training.status === 'COMPLETED') {
      toast.error('Completed trainings cannot be edited.');
      return;
    }
    setForm({ title: training.title, description: training.description });
    setEditing(training);
  };

  const save = async () => {
    if (!form.title.trim() || !form.description.trim()) {
      toast.error('Title and description are required.');
      return;
    }

    setSaving(true);
    try {
      await api.patch(`/v1/trainings/${editing.id}/content`, {
        title: form.title.trim(),
        description: form.description.trim(),
      });
      toast.success('Training title and description updated.');
      setEditing(null);
      loadTrainings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update training.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">My Programme Assignments</h1>
        <p className="page-subtitle">View general training, Assessor Training, and Induction courses assigned to you.</p>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search assigned programmes"
        onClear={() => { setSearch(''); setStatusFilter('ALL'); }}
        resultCount={visibleAssignments}
        totalCount={totalAssignments}
      >
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter training status">
          <option value="ALL">All statuses</option>
          <option value="UPCOMING">Upcoming</option>
          <option value="ONGOING">Ongoing</option>
          <option value="COMPLETED">Completed</option>
          <option value="TO_BE_ANNOUNCED">To be announced</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </DataToolbar>

      {invitations.length > 0 && (
        <section style={{ marginBottom: 28 }} aria-labelledby="assignment-requests-heading">
          <div className="section-header">
            <span id="assignment-requests-heading" className="section-title">Assignment Requests</span>
            <span className="badge badge-pending">{invitations.length} pending</span>
          </div>
          <div className="application-status-grid">
            {invitations.map(invitation => (
              <div className="card" key={invitation.id} style={{ borderColor: 'rgba(245,158,11,0.35)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--amber)', marginBottom: 10 }}>
                  <MailQuestion size={18} />
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>Trainer invitation</span>
                </div>
                <h3 style={{ fontSize: '1rem', marginBottom: 7 }}>{invitation.training.title}</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem', lineHeight: 1.55, marginBottom: 12 }}>
                  {invitation.training.description}
                </p>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', lineHeight: 1.7 }}>
                  <div>{formatDate(invitation.training.trainingDate, invitation.training.timezone)}</div>
                  <div>{formatTime(invitation.training.startTime, invitation.training.timezone)} – {formatTime(invitation.training.endTime, invitation.training.timezone)} · {invitation.training.timezone}</div>
                  <div><Badge value={invitation.training.mode} type="mode" /></div>
                </div>
                <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'rgba(16,185,129,0.08)', color: 'var(--emerald)' }}>
                  <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700 }}>Compensation offered</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: 2 }}>{formatCurrency(invitation.offeredAmount, 'INR')}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                  <button className="btn btn-success btn-sm" disabled={responding === invitation.id}
                    onClick={() => { setTermsTarget(invitation); setTermsAccepted(false); }}>
                    {responding === invitation.id ? <InlineLoader /> : <><CheckCircle size={14} /> Accept</>}
                  </button>
                  <button className="btn btn-danger btn-sm" disabled={responding === invitation.id}
                    onClick={() => { setRejectTarget(invitation); setRejectionReason(''); }}>
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {totalAssignments === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><GraduationCap size={34} /></div>
          <div className="empty-title">No programme assignments yet</div>
          <div className="empty-desc">General training, Assessor Training, and Induction assignments will appear here.</div>
        </div>
      ) : <>
        {trainings.length > 0 && <section aria-labelledby="general-training-heading" style={{ marginBottom: 32 }}>
          <div className="section-header">
            <span id="general-training-heading" className="section-title">General Training</span>
          </div>
          {visibleTrainings.length > 0 ? <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Title</th><th>Date</th><th>Time</th><th>Mode</th><th>Status</th><th>Delivery</th><th>Action</th></tr>
              </thead>
              <tbody>
                {visibleTrainings.map(training => (
                  <tr key={training.id}>
                    <td style={{ fontWeight: 600 }}>{training.title}<TrainerProgress status={training.status} /></td>
                    <td>{formatDate(training.trainingDate, training.timezone)}</td>
                    <td>{formatTime(training.startTime, training.timezone)} – {formatTime(training.endTime, training.timezone)}<div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>{training.timezone}</div></td>
                    <td><Badge value={training.mode} type="mode" /></td>
                    <td><Badge value={training.status} /></td>
                    <td>
                      {training.meetingLink ? (
                        <a className="btn btn-primary btn-sm" href={training.meetingLink} target="_blank" rel="noopener noreferrer">
                          <Video size={14} /> Join Meeting
                        </a>
                      ) : training.mode === 'OFFLINE' ? (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>In person</span>
                      ) : ['UPCOMING', 'ONGOING'].includes(training.status) ? (
                        <span style={{ color: 'var(--amber)', fontSize: '0.8125rem' }}>Link not set</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>—</span>
                      )}
                    </td>
                    <td>
                      {training.status === 'COMPLETED' ? (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Editing locked</span>
                      ) : (
                        <button className="btn btn-secondary btn-sm" disabled={training.status === 'CANCELLED'} onClick={() => openEditor(training)}>
                          <Edit2 size={14} /> Edit Content
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div> : <p className="table-filter-empty">No general training matches these filters.</p>}
        </section>}

        {assessorCourses.length > 0 && <section aria-labelledby="assessor-programmes-heading">
          <div className="section-header">
            <span id="assessor-programmes-heading" className="section-title">Assessor Programmes</span>
          </div>
          {visibleAssessorCourses.length > 0 ? <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Programme</th><th>Course</th><th>Schedule</th><th>Mode</th><th>Status</th><th>Delivery</th></tr>
              </thead>
              <tbody>
                {visibleAssessorCourses.map(course => {
                  const displayStatus = course.status === 'CANCELLED' ? 'CANCELLED' : course.scheduleState;
                  return <tr key={course.id}>
                    <td style={{ fontWeight: 600 }}>{course.pathway === 'ASSESSOR_TRAINING' ? 'Assessor Training' : 'Induction'}</td>
                    <td>{course.title}<TrainerProgress status={displayStatus} scheduleReady={course.scheduleType !== 'TO_BE_ANNOUNCED'} deliveryLabel={course.pathway === 'INDUCTION' ? 'Induction' : 'Training'} /></td>
                    <td>{course.startTime ? <>{formatDate(course.startTime, course.timezone)}<div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{formatTime(course.startTime, course.timezone)} – {formatTime(course.endTime, course.timezone)} · {course.timezone}</div></> : 'To be announced'}</td>
                    <td><Badge value={course.mode} type="mode" /></td>
                    <td><Badge value={displayStatus} /></td>
                    <td>
                      {course.meetingLink ? (
                        <a className="btn btn-primary btn-sm" href={course.meetingLink} target="_blank" rel="noopener noreferrer"><Video size={14} /> Join Meeting</a>
                      ) : course.mode === 'OFFLINE' ? (
                        <span className="trainer-delivery-detail"><MapPin size={14} /> {course.location || 'Location to be confirmed'}</span>
                      ) : ['UPCOMING', 'ONGOING'].includes(displayStatus) ? (
                        <span style={{ color: 'var(--amber)', fontSize: '0.8125rem' }}>Link not set</span>
                      ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div> : <p className="table-filter-empty">No assessor programme matches these filters.</p>}
        </section>}
      </>}

      <Modal open={!!editing} onClose={() => !saving && setEditing(null)} title="Edit Training Content">
        <div className="form-group">
          <label className="form-label" htmlFor="trainer-training-title">Title</label>
          <input
            id="trainer-training-title"
            className="form-input"
            maxLength={160}
            value={form.title}
            onChange={event => setForm(previous => ({ ...previous, title: event.target.value }))}
          />
        </div>
        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="trainer-training-description">Description</label>
          <textarea
            id="trainer-training-description"
            className="form-input"
            maxLength={5000}
            rows={8}
            value={form.description}
            onChange={event => setForm(previous => ({ ...previous, description: event.target.value }))}
          />
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: 12 }}>
          Dates, price, capacity, trainer assignment, meeting links, and other settings can only be changed by an administrator.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={saving} onClick={save}>
            {saving ? <InlineLoader /> : 'Save Changes'}
          </button>
        </div>
      </Modal>

      <Modal open={!!rejectTarget} onClose={() => !responding && setRejectTarget(null)} title="Reject Assignment Request">
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 14 }}>
          Reject the request to teach <strong>{rejectTarget?.training?.title}</strong>? The administrator will need to invite another trainer.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="trainer-rejection-reason">Reason (optional)</label>
          <textarea id="trainer-rejection-reason" className="form-input" maxLength="1000"
            value={rejectionReason} onChange={event => setRejectionReason(event.target.value)}
            placeholder="Explain why you cannot accept this assignment…" />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" disabled={!!responding} onClick={() => setRejectTarget(null)}>Keep Request</button>
          <button className="btn btn-danger" disabled={!!responding}
            onClick={() => respond(rejectTarget, false, rejectionReason)}>
            {responding ? <InlineLoader /> : <><XCircle size={14} /> Reject Assignment</>}
          </button>
        </div>
      </Modal>

      <Modal open={!!termsTarget} onClose={() => !responding && setTermsTarget(null)}
        title="Trainer Assignment Terms" size="xl">
        {termsTarget && (
          <>
            <div className="card" style={{ marginBottom: 16, background: 'rgba(16,185,129,0.08)' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 700 }}>
                Assignment
              </div>
              <h3 style={{ marginTop: 5 }}>{termsTarget.training.title}</h3>
              <div style={{ color: 'var(--text-secondary)', marginTop: 6 }}>
                {formatDate(termsTarget.training.trainingDate, termsTarget.training.timezone)} ·{' '}
                {formatTime(termsTarget.training.startTime, termsTarget.training.timezone)}–{formatTime(termsTarget.training.endTime, termsTarget.training.timezone)} ·{' '}
                {termsTarget.training.timezone}
              </div>
              <div style={{ color: 'var(--emerald)', fontSize: '1.35rem', fontWeight: 800, marginTop: 10 }}>
                Compensation: {formatCurrency(termsTarget.offeredAmount, 'INR')}
              </div>
            </div>

            <div style={{ maxHeight: '45vh', overflowY: 'auto', paddingRight: 8 }} tabIndex="0"
              aria-label="Trainer assignment terms">
              <ol style={{ paddingLeft: 24, display: 'grid', gap: 14 }}>
                {termsTarget.acceptanceTerms?.clauses?.map(clause => (
                  <li key={clause.title} style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{clause.title}.</strong>{' '}
                    {clause.text}
                  </li>
                ))}
              </ol>
            </div>

            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 18, padding: 14,
              border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer' }}>
              <input type="checkbox" checked={termsAccepted}
                onChange={event => setTermsAccepted(event.target.checked)} />
              <span>
                I have read and accept the Trainer Assignment Terms. I agree to conduct this training
                for <strong>{formatCurrency(termsTarget.offeredAmount, 'INR')}</strong>.
              </span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
              <button className="btn btn-success" disabled={!termsAccepted || !!responding}
                onClick={() => respond(termsTarget, true)}>
                {responding ? <InlineLoader /> : <><FileCheck2 size={16} /> Accept Terms & Assignment</>}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
