import { useCallback, useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeft, Check, CheckCircle, ChevronRight, ExternalLink, Eye, Search, UserPlus, UsersRound, XCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import LoadError from '../../components/ui/LoadError';
import { formatDate, formatDateTime, formatCurrency } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';
import DataToolbar from '../../components/ui/DataToolbar';
import TrainingTitle from '../../components/training/TrainingTitle';
import { useSearchParams } from 'react-router-dom';

const applicationSection = (application) => {
  if (application.status === 'REJECTED') return 'failed';
  if (application.payment?.status === 'FAILED' && application.paymentSummary?.approved === 0) return 'failed';
  if (application.status === 'APPROVED') return 'approved';
  return 'pending';
};

const accountName = user => user?.accountType === 'ORGANISATION'
  ? user.organizationName
  : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

function UserCombobox({ users, value, onChange }) {
  const listboxId = useId();
  const selected = users.find(user => String(user.id) === String(value));
  const label = user => user.accountType === 'ORGANISATION'
    ? user.organizationName
    : `${user.firstName} ${user.lastName}`;
  const [query, setQuery] = useState(selected ? label(selected) : '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const current = users.find(user => String(user.id) === String(value));
    setQuery(current ? label(current) : '');
  }, [users, value]);

  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;
    return users.filter(user =>
      label(user).toLowerCase().includes(normalized)
      || user.email.toLowerCase().includes(normalized)
    );
  }, [query, users]);

  const choose = user => {
    onChange(String(user.id));
    setQuery(label(user));
    setOpen(false);
    setActiveIndex(0);
  };

  const onKeyDown = event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index => Math.min(index + 1, Math.max(matches.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && matches[activeIndex]) {
      event.preventDefault();
      choose(matches[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="search-combobox">
      <div className="search-combobox-input">
        <Search size={15} aria-hidden="true" />
        <input id="complimentary-user" className="form-input" type="text" role="combobox"
          aria-autocomplete="list" aria-expanded={open} aria-controls={listboxId}
          aria-activedescendant={open && matches[activeIndex] ? `${listboxId}-${matches[activeIndex].id}` : undefined}
          autoComplete="off" placeholder="Type a user name or email" value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 100)}
          onKeyDown={onKeyDown}
          onChange={event => {
            setQuery(event.target.value);
            onChange('');
            setOpen(true);
            setActiveIndex(0);
          }}
          style={{ paddingLeft: 36 }} />
      </div>
      {open && (
        <div id={listboxId} role="listbox" className="search-combobox-list">
          {matches.length ? matches.map((user, index) => (
            <button id={`${listboxId}-${user.id}`} key={user.id} type="button" role="option"
              aria-selected={String(value) === String(user.id)}
              onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(user)}
              className={`search-combobox-option ${index === activeIndex ? 'active' : ''}`}>
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem' }}>{label(user)}</span>
                <span className="search-combobox-detail">{user.email}</span>
              </span>
              {String(value) === String(user.id) && <Check size={15} color="var(--emerald)" />}
            </button>
          )) : (
            <div className="search-combobox-empty">No matching users</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ManageApplications({ initialTrainingId = null, trainingContext = null, embedded = false, programmeWorkspace = false, initialStatus = null }) {
  const [loadError, setLoadError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedStatus = searchParams.get('status');
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [registerModal, setRegisterModal] = useState(false);
  const [users, setUsers] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [registration, setRegistration] = useState({ userId: '', trainingId: '' });
  const [registering, setRegistering] = useState(false);
  const [enrollModal, setEnrollModal] = useState(false);
  const [enrollment, setEnrollment] = useState({
    userId: '',
    trainingId: '',
    currency: 'INR',
    reason: '',
    attendanceConfirmed: false,
    memberIds: [],
  });
  const [selectedEnrollmentUser, setSelectedEnrollmentUser] = useState(null);
  const [enrollmentUserLoading, setEnrollmentUserLoading] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [attendanceModal, setAttendanceModal] = useState(null);
  const [attendanceReason, setAttendanceReason] = useState('');
  const [attendanceSaving, setAttendanceSaving] = useState(false);
  const [feedbackRequirementModal, setFeedbackRequirementModal] = useState(null);
  const [feedbackWaiverReason, setFeedbackWaiverReason] = useState('');
  const [feedbackRequirementSaving, setFeedbackRequirementSaving] = useState(false);
  const [paymentDetail, setPaymentDetail] = useState(null);
  const [approvePayment, setApprovePayment] = useState(null);
  const [rejectPayment, setRejectPayment] = useState(null);
  const [receivedAmount, setReceivedAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentActioning, setPaymentActioning] = useState(false);
  const [selectedTrainingId, setSelectedTrainingId] = useState(null);
  const [activeSection, setActiveSection] = useState('approved');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [enrollmentFilter, setEnrollmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState(['ALL', 'PENDING', 'APPROVED', 'REJECTED'].includes(initialStatus)
    ? initialStatus
    : ['ALL', 'PENDING', 'APPROVED', 'REJECTED'].includes(requestedStatus) ? requestedStatus : 'ALL');
  const [sort, setSort] = useState('DATE_DESC');
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  const trainingGroups = useMemo(() => {
    const groups = new Map();
    const query = deferredSearch.trim().toLowerCase();
    applications
      .filter(application => statusFilter === 'ALL' || application.status === statusFilter)
      .filter(application => !query || [
        application.applicationNumber,
        application.training?.title,
        application.user?.firstName,
        application.user?.lastName,
        application.user?.organizationName,
        application.user?.email,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .filter(application => enrollmentFilter === 'ALL'
        || application.enrollmentSource === enrollmentFilter)
      .forEach(application => {
      const training = application.training;
      if (!training) return;
      if (!groups.has(training.id)) {
        groups.set(training.id, {
          training,
          applications: [],
          approved: [],
          pending: [],
          failed: [],
        });
      }
      const group = groups.get(training.id);
      group.applications.push(application);
      group[applicationSection(application)].push(application);
    });
    return [...groups.values()].sort((first, second) => {
      if (sort === 'DATE_ASC') {
        return new Date(first.training.trainingDate) - new Date(second.training.trainingDate);
      }
      if (sort === 'TITLE') return first.training.title.localeCompare(second.training.title);
      return new Date(second.training.trainingDate) - new Date(first.training.trainingDate);
    });
  }, [applications, deferredSearch, enrollmentFilter, statusFilter, sort]);

  const selectedGroup = trainingGroups.find(
    group => group.training.id === selectedTrainingId
  ) || (initialTrainingId && trainingContext ? {
    training: trainingContext,
    applications: [],
    approved: [],
    pending: [],
    failed: [],
  } : null);

  const openTraining = (trainingId) => {
    setSelectedTrainingId(trainingId);
    setActiveSection(statusFilter === 'ALL' ? 'approved' : statusFilter === 'REJECTED' ? 'failed' : statusFilter.toLowerCase());
  };

  const loadApplications = useCallback(() => {
    setLoading(true);
    setLoadError('');
    api.get('/v1/applications', { params: { trainingId: initialTrainingId || undefined } }).then(res => setApplications(res.data.data)).catch(() => setLoadError('Unable to load applications.')).finally(() => setLoading(false));
  }, [initialTrainingId]);

  useEffect(() => { loadApplications(); }, [loadApplications]);
  useEffect(() => {
    if (initialTrainingId) setSelectedTrainingId(Number(initialTrainingId));
  }, [initialTrainingId]);
  useEffect(() => {
    if (['ALL', 'PENDING', 'APPROVED', 'REJECTED'].includes(requestedStatus)) setStatusFilter(requestedStatus);
  }, [requestedStatus]);

  const openRegistration = async () => {
    try {
      const [usersResponse, trainingsResponse] = await Promise.all([
        api.get('/v1/users'),
        api.get('/v1/trainings/admin'),
      ]);
      setUsers(usersResponse.data.data.filter(user => user.role === 'USER'));
      setTrainings(trainingsResponse.data.data.filter(training =>
        training.status !== 'CANCELLED' && new Date(training.endTime) > new Date()
      ));
      setRegistration({ userId: '', trainingId: '' });
      setRegisterModal(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to load registration options.');
    }
  };

  const registerWithoutPayment = async () => {
    if (!registration.userId || !registration.trainingId) {
      toast.error('Select both a user and a training.');
      return;
    }
    setRegistering(true);
    try {
      await api.post('/v1/applications/admin-register', registration);
      toast.success('User registered successfully. Payment was waived.');
      setRegisterModal(false);
      loadApplications();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Registration failed.');
    } finally {
      setRegistering(false);
    }
  };

  const openAdministrativeEnrollment = async () => {
    try {
      const [usersResponse, trainingsResponse] = await Promise.all([
        api.get('/v1/users'),
        api.get('/v1/trainings/admin'),
      ]);
      const now = new Date();
      setUsers(usersResponse.data.data.filter(user => user.role === 'USER'));
      setTrainings(trainingsResponse.data.data.filter(training =>
        training.status !== 'CANCELLED'
        && new Date(training.registrationDeadline) < now
        && (isSuperAdmin || new Date(training.endTime) >= now)
      ));
      setEnrollment({
        userId: '',
        trainingId: '',
        currency: 'INR',
        reason: '',
        attendanceConfirmed: false,
        memberIds: [],
      });
      setSelectedEnrollmentUser(null);
      setEnrollModal(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to load enrollment options.');
    }
  };

  const selectedEnrollmentTraining = trainings.find(
    training => String(training.id) === String(enrollment.trainingId)
  );
  const retroactiveEnrollment = selectedEnrollmentTraining
    ? new Date(selectedEnrollmentTraining.endTime) < new Date()
    : false;
  const organizationEnrollment = selectedEnrollmentUser?.accountType === 'ORGANISATION';

  const selectEnrollmentUser = async userId => {
    setEnrollment(previous => ({ ...previous, userId, memberIds: [] }));
    setSelectedEnrollmentUser(null);
    if (!userId) return;
    setEnrollmentUserLoading(true);
    try {
      const response = await api.get(`/v1/users/${userId}`);
      setSelectedEnrollmentUser(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load the account members.');
      setEnrollment(previous => ({ ...previous, userId: '', memberIds: [] }));
    } finally {
      setEnrollmentUserLoading(false);
    }
  };

  const toggleEnrollmentMember = memberId => {
    setEnrollment(previous => ({
      ...previous,
      memberIds: previous.memberIds.includes(memberId)
        ? previous.memberIds.filter(id => id !== memberId)
        : [...previous.memberIds, memberId],
    }));
  };

  const submitAdministrativeEnrollment = async () => {
    if (!enrollment.userId || !enrollment.trainingId || !enrollment.reason.trim()) {
      toast.error('Select a user and training and enter an enrollment reason.');
      return;
    }
    if (organizationEnrollment && enrollment.memberIds.length === 0) {
      toast.error('Select at least one organisation member who attended.');
      return;
    }
    if (retroactiveEnrollment && !enrollment.attendanceConfirmed) {
      toast.error('Confirm attendance for retroactive enrollment.');
      return;
    }
    setEnrolling(true);
    try {
      await api.post('/v1/applications/admin-enroll', enrollment);
      toast.success(
        retroactiveEnrollment
          ? 'Retroactive enrollment created.'
          : 'Late enrollment added to the user’s applications.'
      );
      setEnrollModal(false);
      loadApplications();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Administrative enrollment failed.');
    } finally {
      setEnrolling(false);
    }
  };

  const confirmAttendance = async () => {
    if (!attendanceReason.trim()) {
      toast.error('Enter an attendance confirmation reason.');
      return;
    }
    setAttendanceSaving(true);
    try {
      const response = await api.patch(`/v1/applications/${attendanceModal.id}/attendance`, {
        reason: attendanceReason.trim(),
      });
      setDetail(previous => ({ ...previous, ...response.data.data }));
      setAttendanceModal(null);
      setAttendanceReason('');
      loadApplications();
      toast.success('Attendance confirmed.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to confirm attendance.');
    } finally {
      setAttendanceSaving(false);
    }
  };

  const updateFeedbackRequirement = async () => {
    const required = feedbackRequirementModal.feedbackRequired === false;
    if (!required && !feedbackWaiverReason.trim()) {
      toast.error('Enter why feedback is not required.');
      return;
    }
    setFeedbackRequirementSaving(true);
    try {
      const response = await api.patch(`/v1/applications/${feedbackRequirementModal.id}/feedback-requirement`, {
        required,
        reason: feedbackWaiverReason.trim() || undefined,
      });
      setDetail(previous => ({ ...previous, ...response.data.data }));
      setFeedbackRequirementModal(null);
      setFeedbackWaiverReason('');
      loadApplications();
      toast.success(required ? 'Feedback requirement restored.' : 'Feedback marked as not required.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update the feedback requirement.');
    } finally {
      setFeedbackRequirementSaving(false);
    }
  };

  const viewDetail = (id) => {
    setDetail({});
    setDetailLoading(true);
    api.get(`/v1/applications/${id}`).then(res => setDetail(res.data.data)).finally(() => setDetailLoading(false));
  };

  const paymentFor = application => application.payment
    ? { ...application.payment, application }
    : null;

  const openPaymentScreenshot = async payment => {
    try {
      const response = await api.get(`/payments/${payment.id}/screenshot`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error('Unable to load the payment screenshot.');
    }
  };

  const startPaymentApproval = payment => {
    setApprovePayment(payment);
    setReceivedAmount(String(Number(payment.amount)));
    setPaymentNote('');
  };

  const confirmPaymentApproval = async () => {
    const amount = Number(receivedAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(approvePayment.amount)) {
      toast.error(`Enter an amount between 0.01 and ${formatCurrency(approvePayment.amount, approvePayment.application?.currency)}.`);
      return;
    }
    setPaymentActioning(true);
    try {
      const response = await api.patch(`/payments/${approvePayment.id}/approve`, {
        receivedAmount: amount,
        reason: paymentNote.trim() || undefined,
      });
      const remaining = response.data.data.application?.paymentSummary?.remaining;
      toast.success(remaining > 0 ? `Payment recorded. ${formatCurrency(remaining, approvePayment.application?.currency)} remains due.` : 'Payment approved in full.');
      setApprovePayment(null);
      setPaymentDetail(null);
      loadApplications();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Payment approval failed.');
    } finally {
      setPaymentActioning(false);
    }
  };

  const confirmPaymentRejection = async () => {
    setPaymentActioning(true);
    try {
      await api.patch(`/payments/${rejectPayment.id}/reject`, { remarks: paymentNote.trim() || undefined });
      toast.success('Payment rejected.');
      setRejectPayment(null);
      setPaymentDetail(null);
      setPaymentNote('');
      loadApplications();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Payment rejection failed.');
    } finally {
      setPaymentActioning(false);
    }
  };

  const Row = ({ label, value }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: '0.875rem' }}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: 'right', maxWidth: '60%' }}>{value || '—'}</span>
    </div>
  );

  const ApplicantTable = ({ rows }) => rows.length === 0 ? (
    <div className="empty-state" style={{ padding: '42px 20px' }}>
      <div className="empty-icon"><UsersRound size={30} /></div>
      <div className="empty-title">No {activeSection} applications</div>
      <div className="empty-desc">Applications in this category will appear here.</div>
    </div>
  ) : (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>App #</th><th>Applicant</th><th>Applied</th><th>Application</th><th>Payment</th><th>Details</th></tr>
        </thead>
        <tbody>
          {rows.map(app => (
            <tr key={app.id}>
              <td><code style={{ color: 'var(--indigo-light)', fontSize: '0.8125rem' }}>{app.applicationNumber}</code></td>
              <td>
                <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{accountName(app.user)}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{app.user?.email}</div>
              </td>
              <td style={{ fontSize: '0.8125rem' }}>{formatDate(app.appliedAt)}</td>
              <td>
                {app.status === 'PENDING' && app.payment?.status === 'PENDING'
                  ? <span className="badge badge-pending">PAYMENT REVIEW</span>
                  : <Badge value={app.status} />}
              </td>
              <td>
                {app.paymentSummary
                  ? <div><Badge value={app.paymentSummary.state} /><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginTop: 4 }}>{formatCurrency(app.paymentSummary.approved)} / {formatCurrency(app.paymentSummary.fee)}</div></div>
                  : app.paymentWaived
                    ? <span className="badge badge-approved">WAIVED</span>
                    : Number(app.training?.price) === 0
                      ? <span className="badge badge-approved">FREE</span>
                      : <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Not submitted</span>}
              </td>
              <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn-icon" title="View application" aria-label={`View ${app.applicationNumber}`} onClick={() => viewDetail(app.id)}><Eye size={14} /></button>
                {app.payment?.status === 'PENDING' && <>
                  <button className="btn-icon" title="Review payment proof" aria-label={`Review payment for ${app.applicationNumber}`} onClick={() => setPaymentDetail(paymentFor(app))}><ExternalLink size={14}/></button>
                  <button className="btn-icon" title="Approve payment" aria-label={`Approve payment for ${app.applicationNumber}`} style={{ color: 'var(--emerald)' }} onClick={() => startPaymentApproval(paymentFor(app))}><CheckCircle size={14}/></button>
                  <button className="btn-icon" title="Reject payment" aria-label={`Reject payment for ${app.applicationNumber}`} style={{ color: 'var(--rose)' }} onClick={() => { setRejectPayment(paymentFor(app)); setPaymentNote(''); }}><XCircle size={14}/></button>
                </>}
              </div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (loading) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={loadApplications}/>;

  return (
    <div>
      {!embedded && !programmeWorkspace && <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="page-title">{selectedGroup ? <TrainingTitle training={selectedGroup.training} /> : 'Applications by Training'}</h1>
          <p className="page-subtitle">
            {selectedGroup
              ? `${selectedGroup.applications.length} registered applicant${selectedGroup.applications.length === 1 ? '' : 's'}`
              : `${trainingGroups.length} training${trainingGroups.length === 1 ? '' : 's'} · ${applications.length} total applications`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={openRegistration}>
            <UserPlus size={16} /> Complimentary Registration
          </button>
          <button className="btn btn-primary" onClick={openAdministrativeEnrollment}>
            <UserPlus size={16} /> Late / Retroactive Enrollment
          </button>
        </div>
      </div>}

      {programmeWorkspace && <div className="workspace-inline-actions">
        <div><strong>{initialStatus === 'APPROVED' ? 'Registered participants' : 'Applications by training'}</strong><span>{initialStatus === 'APPROVED' ? 'Browse approved participants and their training records.' : 'Review applications and manage exceptional registrations across general trainings.'}</span></div>
        <div><button className="btn btn-secondary btn-sm" onClick={openRegistration}><UserPlus size={15} /> Complimentary</button><button className="btn btn-primary btn-sm" onClick={openAdministrativeEnrollment}><UserPlus size={15} /> Late / retroactive</button></div>
      </div>}

      {embedded && <div className="workspace-inline-actions">
        <div><strong>Participant workflow</strong><span>Review applications and manage exceptional registrations for this training.</span></div>
        <div><button className="btn btn-secondary btn-sm" onClick={openRegistration}><UserPlus size={15} /> Complimentary</button><button className="btn btn-primary btn-sm" onClick={openAdministrativeEnrollment}><UserPlus size={15} /> Late / retroactive</button></div>
      </div>}

      {!embedded && <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search applicant, email, application number, or training"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'DATE_DESC', label: 'Training date: latest' },
          { value: 'DATE_ASC', label: 'Training date: earliest' },
          { value: 'TITLE', label: 'Training title: A–Z' },
        ]}
        onClear={() => {
          setSearch(''); setEnrollmentFilter('ALL'); setStatusFilter('ALL'); setSort('DATE_DESC');
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', 'ALL'); return next; });
        }}
        resultCount={trainingGroups.reduce((total, group) => total + group.applications.length, 0)}
        totalCount={applications.length}
      >
        <select className="form-input data-toolbar-select" value={enrollmentFilter} onChange={event => setEnrollmentFilter(event.target.value)} aria-label="Filter enrollment type">
          <option value="ALL">All enrollment types</option>
          <option value="STANDARD">Standard</option>
          <option value="COMPLIMENTARY">Complimentary</option>
          <option value="ADMIN_LATE">Admin late</option>
          <option value="SUPER_ADMIN_RETROACTIVE">Retroactive</option>
        </select>
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => {
          setStatusFilter(event.target.value);
          setSelectedTrainingId(null);
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', event.target.value); return next; });
        }} aria-label="Filter application status">
          <option value="ALL">All application statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected / failed</option>
        </select>
      </DataToolbar>}

      {selectedGroup ? (
        <>
          {!embedded && <button className="btn btn-secondary btn-sm" style={{ marginBottom: 18 }} onClick={() => setSelectedTrainingId(null)}>
            <ArrowLeft size={14} /> All Trainings
          </button>}

          <div className="card" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 7 }}>
                  <Badge value={selectedGroup.training.mode} type="mode" />
                  <Badge value={selectedGroup.training.status} />
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                  {formatDate(selectedGroup.training.trainingDate, selectedGroup.training.timezone)}
                  {selectedGroup.training.timezone ? ` · ${selectedGroup.training.timezone}` : ''}
                </div>
              </div>
              <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Training fee: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(selectedGroup.training.price)}</strong>
              </div>
            </div>
          </div>

          <div className="application-status-grid">
            {[
              ['approved', 'Approved', selectedGroup.approved.length, 'var(--emerald)'],
              ['pending', 'Pending', selectedGroup.pending.length, 'var(--amber)'],
              ['failed', 'Failed', selectedGroup.failed.length, 'var(--rose)'],
            ].map(([key, label, count, color]) => (
              <button
                key={key}
                type="button"
                className="card"
                aria-pressed={activeSection === key}
                onClick={() => setActiveSection(key)}
                style={{
                  cursor: 'pointer',
                  textAlign: 'left',
                  borderColor: activeSection === key ? color : 'var(--border)',
                  boxShadow: activeSection === key ? `0 0 0 1px ${color}` : 'none',
                }}
              >
                <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
                <div style={{ color, fontWeight: 800, fontSize: '1.6rem', marginTop: 4 }}>{count}</div>
              </button>
            ))}
          </div>

          <div style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: '1.05rem', textTransform: 'capitalize' }}>{activeSection} Applications</h2>
          </div>
          <ApplicantTable rows={selectedGroup[activeSection]} />
        </>
      ) : trainingGroups.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><UsersRound size={32} /></div>
          <div className="empty-title">No training applications yet</div>
          <div className="empty-desc">Trainings will appear here after someone registers.</div>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Training</th><th>Date</th><th>Mode</th><th>Total</th><th>Approved</th><th>Pending</th><th>Failed</th><th>Open</th></tr>
            </thead>
            <tbody>
              {trainingGroups.map(group => (
                <tr key={group.training.id}>
                  <td>
                    <div style={{ fontSize: '0.9rem' }}><TrainingTitle training={group.training} /></div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{group.training.timezone || '—'}</div>
                  </td>
                  <td style={{ fontSize: '0.8125rem' }}>{formatDate(group.training.trainingDate, group.training.timezone)}</td>
                  <td><Badge value={group.training.mode} type="mode" /></td>
                  <td style={{ fontWeight: 800 }}>{group.applications.length}</td>
                  <td><span className="badge badge-approved">{group.approved.length}</span></td>
                  <td><span className="badge badge-pending">{group.pending.length}</span></td>
                  <td><span className="badge badge-rejected">{group.failed.length}</span></td>
                  <td>
                    <button className="btn btn-secondary btn-sm" onClick={() => openTraining(group.training.id)}>
                      View Applicants <ChevronRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Modal */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Application Details" size="lg">
        {detailLoading ? (
          <div style={{ textAlign: 'center', padding: 32 }}><div className="spinner" /></div>
        ) : detail && Object.keys(detail).length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            <div>
              <h4 style={{ marginBottom: 12, color: 'var(--indigo-light)' }}>Application Info</h4>
              <Row label="App Number" value={detail.applicationNumber} />
              <Row label="Status" value={<Badge value={detail.status} />} />
              <Row label="Applied At" value={formatDateTime(detail.appliedAt)} />
              <Row label="Approved At" value={formatDateTime(detail.approvedAt)} />
              <Row label="Approved By" value={detail.approvedBy ? `${detail.approvedBy.firstName} ${detail.approvedBy.lastName}` : null} />
              <Row label="Remarks" value={detail.remarks} />
              <Row label="Enrollment Type" value={detail.enrollmentSource?.replaceAll('_', ' ')} />
              <Row label="Enrollment Reason" value={detail.enrollmentReason} />
              <Row label="Attendance Confirmed" value={detail.attendanceConfirmed ? 'Yes' : 'No'} />
              <Row label="Attendance Confirmed At" value={formatDateTime(detail.attendanceConfirmedAt)} />
              <Row label="Payment Waived" value={detail.paymentWaived ? 'Yes' : 'No'} />
              <Row label="Payment Currency" value={detail.currency} />
              <Row label="Seats / Attendees" value={detail.seatCount} />
              <Row label="GST Number" value={detail.gstNumber} />
              <Row label="Waived By" value={detail.paymentWaivedBy ? `${detail.paymentWaivedBy.firstName} ${detail.paymentWaivedBy.lastName}` : null} />
              <Row label="Waived At" value={formatDateTime(detail.paymentWaivedAt)} />
              <Row label="Feedback" value={detail.feedback || detail.feedbackSubmissions?.length ? 'Submitted' : detail.feedbackRequired === false ? 'Not required' : 'Required'} />
              {detail.status === 'APPROVED' && !detail.feedback && !detail.feedbackSubmissions?.length && (
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={() => {
                  setFeedbackRequirementModal(detail);
                  setFeedbackWaiverReason('');
                }}>
                  {detail.feedbackRequired === false ? 'Require feedback' : 'Mark feedback not required'}
                </button>
              )}
              {detail.enrollmentSource === 'ADMIN_LATE'
                && !detail.attendanceConfirmed
                && new Date(detail.training?.endTime) < new Date() && (
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ marginTop: 14 }}
                    onClick={() => {
                      setAttendanceModal(detail);
                      setAttendanceReason('');
                    }}
                  >
                    Confirm Attendance
                  </button>
                )}
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <h4 style={{ marginBottom: 12, color: 'var(--violet)' }}>Training Attendees</h4>
              {detail.attendees?.length ? detail.attendees.map(attendee => (
                <div key={attendee.id} style={{ padding: 10, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ fontWeight: 600 }}>{attendee.fullName}</span>
                  <span style={{ color: 'var(--text-muted)' }}>Certificate: {attendee.certificateDisplayName || 'Not provided'}</span>
                </div>
              )) : <span style={{ color: 'var(--text-muted)' }}>No attendee records.</span>}
            </div>
            <div>
              <h4 style={{ marginBottom: 12, color: 'var(--cyan-light)' }}>Applicant</h4>
              <Row label={detail.user?.accountType === 'ORGANISATION' ? 'Organisation' : 'Name'} value={accountName(detail.user)} />
              <Row label="Email" value={detail.user?.email} />
              <Row label="Phone" value={detail.user?.phone} />
            </div>
            <div>
              <h4 style={{ marginBottom: 12, color: 'var(--emerald)' }}>Training</h4>
              <Row label="Title" value={<TrainingTitle training={detail.training} />} />
              <Row label="Date" value={formatDate(detail.training?.trainingDate, detail.training?.timezone)} />
              <Row label="Mode" value={<Badge value={detail.training?.mode} type="mode" />} />
              <Row label="Price" value={formatCurrency(detail.training?.price)} />
            </div>
            <div>
              <h4 style={{ marginBottom: 12, color: 'var(--amber)' }}>Payment</h4>
              {detail.payments?.length ? (
                <>
                  <Row label="Payment State" value={<Badge value={detail.paymentSummary?.state} />} />
                  <Row label="Fee at Registration" value={formatCurrency(detail.paymentSummary?.fee)} />
                  <Row label="Verified" value={formatCurrency(detail.paymentSummary?.approved)} />
                  <Row label="Pending" value={formatCurrency(detail.paymentSummary?.pending)} />
                  <Row label="Remaining" value={formatCurrency(detail.paymentSummary?.remaining)} />
                  <Row label="Installments" value={detail.payments.length} />
                </>
              ) : <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No payment submitted.</p>}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={registerModal} onClose={() => !registering && setRegisterModal(false)} title="Register User Without Payment">
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 18 }}>
          This creates an approved registration, reserves a seat, and gives the selected user access without requiring payment.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="complimentary-user">User</label>
          <UserCombobox
            users={users}
            value={registration.userId}
            onChange={userId => setRegistration(previous => ({ ...previous, userId }))}
          />
        </div>
        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="complimentary-training">Training</label>
          <select
            id="complimentary-training"
            className="form-input"
            value={registration.trainingId}
            onChange={event => setRegistration(previous => ({ ...previous, trainingId: event.target.value }))}
          >
            <option value="">Select a training</option>
            {trainings.map(training => (
              <option key={training.id} value={training.id}>
                {training.title} — {formatDate(training.trainingDate, training.timezone)}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" disabled={registering} onClick={() => setRegisterModal(false)}>Cancel</button>
          <button className="btn btn-primary" disabled={registering || !registration.userId || !registration.trainingId} onClick={registerWithoutPayment}>
            {registering ? <InlineLoader /> : 'Register & Waive Payment'}
          </button>
        </div>
      </Modal>

      <Modal
        open={enrollModal}
        onClose={() => !enrolling && setEnrollModal(false)}
        title={retroactiveEnrollment ? 'Create Retroactive Enrollment' : 'Create Late Enrollment'}
        size="lg"
      >
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 18 }}>
          This places the training in the user’s My Applications tab. Payment is still required unless the training is free.
        </p>
        <div className="form-group">
          <label className="form-label">User or Organisation *</label>
          <UserCombobox
            users={users}
            value={enrollment.userId}
            onChange={selectEnrollmentUser}
          />
        </div>
        {enrollmentUserLoading && <div style={{ marginTop: 12 }}><InlineLoader /> Loading account…</div>}
        {organizationEnrollment && (
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label">
              Members who {retroactiveEnrollment ? 'attended' : 'will attend'} *
            </label>
            {!selectedEnrollmentUser.organizationMembers?.length ? (
              <div className="empty-state" style={{ padding: 18 }}>
                <div className="empty-title">This organisation has no active members</div>
              </div>
            ) : (
              <div className="card" style={{ padding: 8, maxHeight: 230, overflowY: 'auto' }}>
                {selectedEnrollmentUser.organizationMembers.map(member => (
                  <label key={member.id} style={{
                    display: 'flex', gap: 10, alignItems: 'center', padding: '9px 8px',
                    borderBottom: '1px solid var(--border)', cursor: 'pointer',
                  }}>
                    <input
                      type="checkbox"
                      checked={enrollment.memberIds.includes(member.id)}
                      onChange={() => toggleEnrollmentMember(member.id)}
                    />
                    <span>
                      <strong>{member.fullName}</strong>
                      {member.email && <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>{member.email}</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 6 }}>
              {enrollment.memberIds.length} attendee{enrollment.memberIds.length === 1 ? '' : 's'} selected. The organisation will pay for this quantity.
            </span>
          </div>
        )}
        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="late-enrollment-training">Training *</label>
          <select
            id="late-enrollment-training"
            className="form-input"
            value={enrollment.trainingId}
            onChange={event => setEnrollment(previous => ({
              ...previous,
              trainingId: event.target.value,
              attendanceConfirmed: false,
            }))}
          >
            <option value="">Select a closed, ongoing, or completed training</option>
            {trainings.map(training => {
              const completed = new Date(training.endTime) < new Date();
              return (
                <option key={training.id} value={training.id}>
                  {training.title} — {formatDate(training.trainingDate, training.timezone)}
                  {completed ? ' — COMPLETED' : ''}
                </option>
              );
            })}
          </select>
        </div>
        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="late-enrollment-currency">Payment Currency *</label>
          <select
            id="late-enrollment-currency"
            className="form-input"
            value={enrollment.currency}
            onChange={event => setEnrollment(previous => ({ ...previous, currency: event.target.value }))}
          >
            <option value="INR">INR</option>
            <option value="USD">USD</option>
          </select>
        </div>
        <div className="form-group" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="late-enrollment-reason">Enrollment Reason *</label>
          <textarea
            id="late-enrollment-reason"
            className="form-input"
            maxLength={1000}
            value={enrollment.reason}
            onChange={event => setEnrollment(previous => ({ ...previous, reason: event.target.value }))}
            placeholder="Explain why the user is being enrolled after normal registration closed."
          />
        </div>
        {retroactiveEnrollment && (
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 16, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            <input
              type="checkbox"
              checked={enrollment.attendanceConfirmed}
              onChange={event => setEnrollment(previous => ({
                ...previous,
                attendanceConfirmed: event.target.checked,
              }))}
            />
            <span>
              I confirm that this person attended the completed training. This confirmation will be audited.
            </span>
          </label>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" disabled={enrolling} onClick={() => setEnrollModal(false)}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={
              enrolling
              || !enrollment.userId
              || !enrollment.trainingId
              || !enrollment.reason.trim()
              || enrollmentUserLoading
              || (organizationEnrollment && enrollment.memberIds.length === 0)
              || (retroactiveEnrollment && !enrollment.attendanceConfirmed)
            }
            onClick={submitAdministrativeEnrollment}
          >
            {enrolling ? <InlineLoader /> : retroactiveEnrollment ? 'Create Retroactive Enrollment' : 'Create Late Enrollment'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!attendanceModal}
        onClose={() => !attendanceSaving && setAttendanceModal(null)}
        title="Confirm Training Attendance"
      >
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 16 }}>
          Confirm that {attendanceModal?.user?.firstName} {attendanceModal?.user?.lastName} attended this training.
          This action is recorded in the audit log.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="attendance-reason">Confirmation Reason *</label>
          <textarea
            id="attendance-reason"
            className="form-input"
            maxLength={1000}
            value={attendanceReason}
            onChange={event => setAttendanceReason(event.target.value)}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button className="btn btn-secondary" disabled={attendanceSaving} onClick={() => setAttendanceModal(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={attendanceSaving || !attendanceReason.trim()} onClick={confirmAttendance}>
            {attendanceSaving ? <InlineLoader /> : 'Confirm Attendance'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!feedbackRequirementModal}
        onClose={() => !feedbackRequirementSaving && setFeedbackRequirementModal(null)}
        title={feedbackRequirementModal?.feedbackRequired === false ? 'Require Feedback' : 'Skip Feedback Requirement'}
      >
        {feedbackRequirementModal?.feedbackRequired === false ? (
          <p className="text-muted">Restore feedback as a requirement before certificates can be issued for this registration.</p>
        ) : <>
          <p className="text-muted">
            This will mark feedback as not required for the {feedbackRequirementModal?.user?.accountType === 'ORGANISATION' ? 'entire organisation registration' : 'participant'} and allow certificate issuance without a response.
          </p>
          <div className="form-group" style={{ marginTop: 16 }}>
            <label className="form-label" htmlFor="feedback-waiver-reason">Reason *</label>
            <textarea id="feedback-waiver-reason" className="form-input" maxLength={1000} value={feedbackWaiverReason} onChange={event => setFeedbackWaiverReason(event.target.value)} />
          </div>
        </>}
        <div className="modal-footer">
          <button className="btn btn-secondary" disabled={feedbackRequirementSaving} onClick={() => setFeedbackRequirementModal(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={feedbackRequirementSaving || (feedbackRequirementModal?.feedbackRequired !== false && !feedbackWaiverReason.trim())} onClick={updateFeedbackRequirement}>
            {feedbackRequirementSaving ? <InlineLoader /> : feedbackRequirementModal?.feedbackRequired === false ? 'Require Feedback' : 'Confirm No Feedback Required'}
          </button>
        </div>
      </Modal>

      <Modal open={!!paymentDetail} onClose={() => setPaymentDetail(null)} title="Review Payment" size="lg">
        {paymentDetail && <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Row label="Applicant" value={accountName(paymentDetail.application?.user)} />
            <Row label="Training" value={<TrainingTitle training={paymentDetail.application?.training} />} />
            <Row label="Submitted amount" value={formatCurrency(paymentDetail.amount, paymentDetail.application?.currency)} />
            <Row label="Method" value={<Badge value={paymentDetail.paymentMethod} />} />
            <Row label="Transaction ID" value={paymentDetail.transactionId} />
            <Row label="Status" value={<Badge value={paymentDetail.status} />} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" type="button" onClick={() => openPaymentScreenshot(paymentDetail)}><ExternalLink size={15}/> View payment proof</button>
            {paymentDetail.status === 'PENDING' && <>
              <button className="btn btn-success" type="button" onClick={() => { startPaymentApproval(paymentDetail); setPaymentDetail(null); }}><CheckCircle size={15}/> Approve</button>
              <button className="btn btn-danger" type="button" onClick={() => { setRejectPayment(paymentDetail); setPaymentNote(''); setPaymentDetail(null); }}><XCircle size={15}/> Reject</button>
            </>}
          </div>
        </div>}
      </Modal>

      <Modal open={!!approvePayment} onClose={() => !paymentActioning && setApprovePayment(null)} title="Record Payment Received">
        {approvePayment && <div>
          <p className="text-muted">The participant submitted proof for <strong>{formatCurrency(approvePayment.amount, approvePayment.application?.currency)}</strong>. Record the amount actually received.</p>
          <div className="form-group" style={{ marginTop: 16 }}>
            <label className="form-label" htmlFor="combined-payment-received">Actual amount received</label>
            <input id="combined-payment-received" className="form-input" type="number" min="0.01" max={Number(approvePayment.amount)} step="0.01" value={receivedAmount} onChange={event => setReceivedAmount(event.target.value)} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="combined-payment-note">Verification note (optional)</label>
            <textarea id="combined-payment-note" className="form-input" maxLength="1000" value={paymentNote} onChange={event => setPaymentNote(event.target.value)} />
          </div>
          <div className="modal-footer"><button className="btn btn-secondary" disabled={paymentActioning} onClick={() => setApprovePayment(null)}>Cancel</button><button className="btn btn-success" disabled={paymentActioning || !receivedAmount} onClick={confirmPaymentApproval}>{paymentActioning ? <InlineLoader /> : 'Confirm received amount'}</button></div>
        </div>}
      </Modal>

      <Modal open={!!rejectPayment} onClose={() => !paymentActioning && setRejectPayment(null)} title="Reject Payment">
        <p className="text-muted">Add a reason so the participant knows what needs to be corrected.</p>
        <textarea className="form-input" style={{ marginTop: 14 }} maxLength="1000" value={paymentNote} onChange={event => setPaymentNote(event.target.value)} placeholder="For example: payment proof is unreadable" />
        <div className="modal-footer"><button className="btn btn-secondary" disabled={paymentActioning} onClick={() => setRejectPayment(null)}>Cancel</button><button className="btn btn-danger" disabled={paymentActioning} onClick={confirmPaymentRejection}>{paymentActioning ? <InlineLoader /> : 'Reject payment'}</button></div>
      </Modal>
    </div>
  );
}
