import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import LoadError from '../../components/ui/LoadError';
import { Award, Ban, BookOpen, Check, ChevronDown, ClipboardList, LayoutDashboard, MessageSquare, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, UserMinus } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import { formatDate, formatCurrency } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';
import NotificationCountBadge from '../../components/ui/NotificationCountBadge';
import TrainingTitle from '../../components/training/TrainingTitle';
import { useAuth } from '../../context/AuthContext';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { prepareTrainingImage } from '../../utils/trainingImage';
import ManageApplications from './ManageApplications';
import ManageCertificates from './ManageCertificates';
import FeedbackManagement from './FeedbackManagement';

const WORKSPACE_VIEWS = [
  ['OVERVIEW', 'Overview', 'Programme status and next actions', LayoutDashboard, 'indigo'],
  ['TRAININGS', 'Trainings', 'Create and manage each training', BookOpen, 'cyan'],
  ['APPLICATIONS', 'Applications & Payments', 'Registration, payment review, and exceptions', ClipboardList, 'amber'],
  ['FEEDBACK', 'Feedback', 'Forms, responses, and completion status', MessageSquare, 'amber'],
  ['CERTIFICATES', 'Certificates', 'Generate, review, and issue records', Award, 'cyan'],
];

const TIMEZONES = [
  ['Asia/Kolkata', 'India — Asia/Kolkata (IST)'],
  ['UTC', 'UTC'],
  ['Asia/Dubai', 'Dubai — Asia/Dubai'],
  ['Asia/Singapore', 'Singapore — Asia/Singapore'],
  ['Asia/Shanghai', 'China — Asia/Shanghai'],
  ['Asia/Tokyo', 'Japan — Asia/Tokyo'],
  ['Australia/Sydney', 'Australia — Sydney'],
  ['Europe/London', 'United Kingdom — London'],
  ['Europe/Berlin', 'Central Europe — Berlin'],
  ['America/Toronto', 'Canada — Toronto'],
  ['America/Vancouver', 'Canada — Vancouver'],
  ['America/New_York', 'USA — New York'],
  ['America/Chicago', 'USA — Chicago'],
  ['America/Denver', 'USA — Denver'],
  ['America/Los_Angeles', 'USA — Los Angeles'],
];

const emptyTrainerOffer = () => ({ trainerId: '', offeredAmount: '' });
const EMPTY_FORM = {
  title: '', description: '', trainerOffers: [emptyTrainerOffer()],
  startTime: '', endTime: '', meetingLink: '', registrationDeadline: '', timezone: 'Asia/Kolkata',
  mode: 'ONLINE', price: '', priceUSD: '', capacity: '',
  certificatePrefix: 'CERT', imageUrl: '', editReason: '',
};

function trainingLifecycle(training) {
  if (!training || training === 'create') return 'REGISTRATION_OPEN';
  const now = Date.now();
  if (now <= new Date(training.registrationDeadline).getTime()) return 'REGISTRATION_OPEN';
  if (now < new Date(training.startTime).getTime()) return 'REGISTRATION_CLOSED';
  if (now <= new Date(training.endTime).getTime()) return 'ONGOING';
  return 'COMPLETED';
}

function zonedParts(iso, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}
function toDateTimeLocal(iso, timezone) {
  if (!iso) return '';
  const parts = zonedParts(iso, timezone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function TrainerCombobox({ trainers, value, onChange, disabled = false }) {
  const listboxId = useId();
  const selectedTrainer = trainers.find(trainer => String(trainer.id) === String(value));
  const trainerLabel = (trainer) => `${trainer.firstName} ${trainer.lastName}`;
  const [query, setQuery] = useState(selectedTrainer ? trainerLabel(selectedTrainer) : '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const selected = trainers.find(trainer => String(trainer.id) === String(value));
    setQuery(selected ? trainerLabel(selected) : '');
  }, [trainers, value]);

  const filteredTrainers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return trainers;
    return trainers.filter(trainer =>
      trainerLabel(trainer).toLowerCase().includes(normalized)
      || trainer.email?.toLowerCase().includes(normalized)
    );
  }, [query, trainers]);

  const selectTrainer = (trainer) => {
    onChange(trainer ? String(trainer.id) : '');
    setQuery(trainer ? trainerLabel(trainer) : '');
    setOpen(false);
    setActiveIndex(0);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index => Math.min(index + 1, filteredTrainers.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && filteredTrainers[activeIndex]) {
      event.preventDefault();
      selectTrainer(filteredTrainers[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="search-combobox">
      <div className="search-combobox-input">
        <Search size={15} aria-hidden="true" />
        <input
          className="form-input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && filteredTrainers[activeIndex] ? `${listboxId}-${filteredTrainers[activeIndex].id}` : undefined}
          placeholder="Type a trainer name or email"
          value={query}
          disabled={disabled}
          onFocus={() => !disabled && setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 100)}
          onKeyDown={onKeyDown}
          onChange={event => {
            setQuery(event.target.value);
            onChange('');
            setOpen(true);
            setActiveIndex(0);
          }}
          style={{ paddingLeft: 36 }}
        />
      </div>
      {open && (
        <div
          id={listboxId}
          role="listbox"
          className="search-combobox-list"
        >
          {!query.trim() && (
            <button type="button" role="option" aria-selected={!value}
              onMouseDown={event => event.preventDefault()} onClick={() => selectTrainer(null)}
              className={`search-combobox-option ${!value ? 'active' : ''}`}>
              No trainer assigned
            </button>
          )}
          {filteredTrainers.length ? filteredTrainers.map((trainer, index) => (
            <button
              id={`${listboxId}-${trainer.id}`}
              key={trainer.id}
              type="button"
              role="option"
              aria-selected={String(value) === String(trainer.id)}
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectTrainer(trainer)}
              className={`search-combobox-option ${index === activeIndex ? 'active' : ''}`}
            >
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem' }}>{trainerLabel(trainer)}</span>
                <span className="search-combobox-detail">{trainer.email}</span>
              </span>
              {String(value) === String(trainer.id) && <Check size={15} color="var(--emerald)" />}
            </button>
          )) : (
            <div role="option" aria-disabled="true" style={{ padding: 12, color: 'var(--text-muted)', fontSize: '0.8125rem', textAlign: 'center' }}>
              No matching trainers
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ManageTrainings() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [trainings, setTrainings] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [workspaceRecords, setWorkspaceRecords] = useState({ payments: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [modal, setModal] = useState(null); // null | 'create' | training-object
  const [form, setForm] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [imageRemoved, setImageRemoved] = useState(false);
  const initialFormRef = useRef(JSON.stringify(EMPTY_FORM));
  useUnsavedChanges(Boolean(modal) && (JSON.stringify(form) !== initialFormRef.current || Boolean(imageFile) || imageRemoved));
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [uncancelTarget, setUncancelTarget] = useState(null);
  const [removeTrainerTarget, setRemoveTrainerTarget] = useState(null);
  const [removeTrainerReason, setRemoveTrainerReason] = useState('');
  const [removingTrainer, setRemovingTrainer] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const requestedStatus = searchParams.get('status');
  const requestedEdit = searchParams.get('edit');
  const requestedView = searchParams.get('view')?.toUpperCase();
  const workspaceView = WORKSPACE_VIEWS.some(([value]) => value === requestedView)
    ? requestedView
    : 'TRAININGS';
  const [statusFilter, setStatusFilter] = useState(['ALL', 'UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED'].includes(requestedStatus) ? requestedStatus : 'ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [registrationFilter, setRegistrationFilter] = useState('ALL');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('DATE_ASC');
  const toast = useToast();
  const { isSuperAdmin } = useAuth();
  const editLifecycle = trainingLifecycle(modal);
  const canEdit = field => {
    if (modal === 'create' || editLifecycle === 'REGISTRATION_OPEN') return true;
    if (editLifecycle === 'REGISTRATION_CLOSED') {
      return ['title', 'description', 'trainerOffers', 'startTime', 'endTime', 'registrationDeadline', 'meetingLink', 'capacity'].includes(field);
    }
    if (editLifecycle === 'ONGOING') {
      return ['title', 'description', 'trainerOffers', 'endTime', 'meetingLink', 'capacity'].includes(field);
    }
    return isSuperAdmin
      ? ['title', 'description', 'meetingLink', 'certificatePrefix', 'capacity', 'trainerOffers'].includes(field)
      : ['title', 'description', 'capacity', 'trainerOffers'].includes(field);
  };

  const load = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.get('/v1/trainings/admin'),
      api.get('/v1/users/trainers'),
      api.get('/payments'),
    ])
      .then(([tr, tn, payments]) => {
        setTrainings(tr.data.data);
        setTrainers(tn.data.data);
        setWorkspaceRecords({
          payments: payments.data.data,
        });
      })
      .catch(error => setLoadError(error.response?.data?.message || 'Trainings could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (['ALL', 'UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED'].includes(requestedStatus)) setStatusFilter(requestedStatus);
  }, [requestedStatus]);

  const visibleTrainings = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    return trainings
      .filter(training => !query
        || training.title?.toLowerCase().includes(query)
        || training.certificatePrefix?.toLowerCase().includes(query)
        || training.trainerAssignments?.some(assignment =>
          `${assignment.trainer.firstName} ${assignment.trainer.lastName}`.toLowerCase().includes(query)
        )
        || training.pendingTrainerInvitations?.some(invitation =>
          `${invitation.trainer.firstName} ${invitation.trainer.lastName}`.toLowerCase().includes(query)
        ))
      .filter(training => statusFilter === 'ALL' || training.status === statusFilter)
      .filter(training => modeFilter === 'ALL' || training.mode === modeFilter)
      .filter(training => {
        const deadline = new Date(training.registrationDeadline).getTime();
        const now = Date.now();
        if (registrationFilter === 'OPEN') return deadline > now;
        if (registrationFilter === 'CLOSED') return deadline <= now;
        if (registrationFilter === 'CLOSING') {
          return deadline > now && deadline <= now + 48 * 60 * 60 * 1000;
        }
        return true;
      })
      .filter(training => !dateFrom || new Date(training.startTime) >= new Date(`${dateFrom}T00:00:00`))
      .filter(training => !dateTo || new Date(training.startTime) <= new Date(`${dateTo}T23:59:59.999`))
      .sort((first, second) => {
        if (sort === 'DATE_DESC') return new Date(second.startTime) - new Date(first.startTime);
        if (sort === 'DEADLINE') return new Date(first.registrationDeadline) - new Date(second.registrationDeadline);
        if (sort === 'TITLE') return first.title.localeCompare(second.title);
        if (sort === 'CREATED_DESC') return new Date(second.createdAt) - new Date(first.createdAt);
        return new Date(first.startTime) - new Date(second.startTime);
      });
  }, [trainings, deferredSearch, statusFilter, modeFilter, registrationFilter, dateFrom, dateTo, sort]);

  const openCreate = () => {
    const nextForm = { ...EMPTY_FORM, trainerOffers: EMPTY_FORM.trainerOffers.map(offer => ({ ...offer })) };
    initialFormRef.current = JSON.stringify(nextForm);
    setForm(nextForm);
    setImageFile(null);
    setImagePreview('');
    setImageRemoved(false);
    setModal('create');
  };
  const openEdit = (t) => {
    const timezone = t.timezone || 'Asia/Kolkata';
    const nextForm = {
      title: t.title, description: t.description,
      trainerOffers: [
        ...(t.trainerAssignments || []).map(assignment => ({
          trainerId: String(assignment.trainer.id),
          offeredAmount: String(assignment.agreedAmount),
          accepted: true,
        })),
        ...(t.pendingTrainerInvitations || []).map(invitation => ({
          trainerId: String(invitation.trainerId),
          offeredAmount: String(invitation.offeredAmount),
        })),
      ].length ? [
        ...(t.trainerAssignments || []).map(assignment => ({
          trainerId: String(assignment.trainer.id),
          offeredAmount: String(assignment.agreedAmount),
          accepted: true,
        })),
        ...(t.pendingTrainerInvitations || []).map(invitation => ({
          trainerId: String(invitation.trainerId),
          offeredAmount: String(invitation.offeredAmount),
        })),
      ] : [emptyTrainerOffer()],
      startTime: toDateTimeLocal(t.startTime, timezone),
      endTime: toDateTimeLocal(t.endTime, timezone),
      meetingLink: t.meetingLink || '',
      registrationDeadline: toDateTimeLocal(t.registrationDeadline, timezone),
      timezone,
      mode: t.mode, price: t.price, priceUSD: t.priceUSD ?? '', capacity: t.capacity,
      certificatePrefix: t.certificatePrefix, imageUrl: t.imageUrl ?? '', editReason: '',
    };
    initialFormRef.current = JSON.stringify(nextForm);
    setForm(nextForm);
    setImageFile(null);
    setImagePreview(t.imageUrl || '');
    setImageRemoved(false);
    setModal(t);
  };
  useEffect(() => {
    if (!requestedEdit || modal || !trainings.length) return;
    const selected = trainings.find(training => String(training.id) === String(requestedEdit));
    if (selected) openEdit(selected);
  }, [requestedEdit, trainings, modal]);

  const closeTrainingModal = () => {
    if (submitting) return;
    const hasUnsavedChanges = JSON.stringify(form) !== initialFormRef.current || imageFile || imageRemoved;
    if (hasUnsavedChanges && !window.confirm('Discard your unsaved training changes?')) return;
    setModal(null);
    setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('edit'); return next; }, { replace: true });
  };

  const prepareSelectedTrainingImage = async selected => {
    if (!selected) return;
    try {
      const prepared = await prepareTrainingImage(selected);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(prepared.type)) {
        throw new Error('Choose a JPG, PNG, WebP, or PDF file.');
      }
      if (imagePreview.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
      setImageFile(prepared);
      setImagePreview(URL.createObjectURL(prepared));
      setImageRemoved(false);
    } catch (error) {
      toast.error(error.message || 'Unable to prepare this training image.');
    }
  };
  const selectTrainingImage = event => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    prepareSelectedTrainingImage(selected);
  };

  const removeSelectedImage = () => {
    if (imagePreview.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview('');
    setImageRemoved(true);
  };

  const handleSave = async () => {
    if (modal !== 'create' && editLifecycle !== 'REGISTRATION_OPEN' && !form.editReason.trim()) {
      toast.error('Enter a reason for changing a training after registration has closed.');
      return;
    }
    if (!form.startTime || !form.endTime) {
      toast.error('Training start and end date/time are required.');
      return;
    }
    if (form.endTime <= form.startTime) {
      toast.error('Training end date/time must be later than its start date/time.');
      return;
    }
    if (!form.registrationDeadline || form.registrationDeadline >= form.startTime) {
      toast.error('Registration deadline must include a time and be before the training starts.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        trainerOffers: form.trainerOffers
          .filter(offer => offer.trainerId)
          .map(offer => ({ trainerId: Number(offer.trainerId), offeredAmount: Number(offer.offeredAmount) })),
        price: Number(form.price),
        priceUSD: Number(form.priceUSD),
        capacity: Number(form.capacity),
        registrationDeadline: form.registrationDeadline || undefined,
        trainingDate: form.startTime.slice(0, 10),
        startTime: form.startTime,
        endTime: form.endTime,
      };
      let response;
      const requestBody = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        requestBody.append(key, key === 'trainerOffers' ? JSON.stringify(value) : (value ?? ''));
      });
      if (imageFile) requestBody.append('image', imageFile);
      if (imageRemoved) requestBody.append('removeImage', 'true');
      if (modal === 'create') {
        response = await api.post('/v1/trainings', requestBody);
        toast.success(response.data.data.pendingTrainerInvitation
          ? 'Training created and trainer invitation sent.'
          : 'Training created!');
      } else {
        response = await api.patch(`/v1/trainings/${modal.id}`, requestBody);
        toast.success(response.data.data.pendingTrainerInvitation
          ? 'Training updated and trainer invitation is pending.'
          : 'Training updated!');
      }
      setModal(null);
      setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('edit'); return next; }, { replace: true });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save training.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    try {
      const response = await api.delete(`/v1/trainings/${deleteTarget.id}`);
      toast.success(response.data.data?.action === 'cancelled'
        ? 'Training cancelled. Further registrations are now blocked.'
        : 'Training deleted.');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed.');
    }
  };

  const handleUncancel = async () => {
    setSubmitting(true);
    try {
      await api.patch(`/v1/trainings/${uncancelTarget.id}/uncancel`);
      toast.success('Training restored. Its normal registration rules apply again.');
      setUncancelTarget(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to restore training.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveTrainer = async () => {
    if (!removeTrainerReason.trim()) {
      toast.error('Enter a reason for removing the trainer.');
      return;
    }
    setRemovingTrainer(true);
    try {
      await api.delete(
        `/v1/trainings/${removeTrainerTarget.training.id}/trainers/${removeTrainerTarget.assignment.trainer.id}`,
        { data: { reason: removeTrainerReason.trim() } }
      );
      toast.success('Trainer removed from the training.');
      setRemoveTrainerTarget(null);
      setRemoveTrainerReason('');
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to remove trainer.');
    } finally {
      setRemovingTrainer(false);
    }
  };

  const onChange = (e) => setForm(p => ({ ...p, [e.target.name]: e.target.value }));

  const changeWorkspaceView = nextView => setSearchParams(previous => {
    const next = new URLSearchParams(previous);
    next.set('view', nextView.toLowerCase());
    if (nextView !== 'TRAININGS') {
      next.delete('status');
      next.delete('edit');
    }
    return next;
  });

  const workspaceCounts = {
    payments: workspaceRecords.payments.filter(item => item.status === 'PENDING').length,
  };

  if (loading) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={load}/>;

  return (
    <div className="general-training-programme-page">
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <span className="assessor-eyebrow">General programmes</span>
          <h1 className="page-title">General Trainings</h1>
          <p className="page-subtitle">Manage training runs, participants, payments, certificates, and feedback from one workspace.</p>
        </div>
        {workspaceView === 'TRAININGS' && <button id="create-training-btn" className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Create Training</button>}
      </div>

      <div className="assessor-section-grid assessor-primary-navigation general-training-navigation">
        {WORKSPACE_VIEWS.map(([value, label, description, Icon, tone]) => <button key={value} className={`assessor-section-card ${tone} ${workspaceView === value ? 'active' : ''}`} type="button" onClick={() => changeWorkspaceView(value)} aria-pressed={workspaceView === value}>
            <span className="assessor-section-icon"><Icon size={22}/></span>
            <span className="assessor-section-copy"><strong>{label}</strong><small>{description}</small></span>
            <NotificationCountBadge count={value === 'APPLICATIONS' ? workspaceCounts.payments : 0} />
          </button>)}
      </div>

      {workspaceView === 'OVERVIEW' && <div>
        <section className="assessor-content-panel">
          <div className="assessor-content-heading"><div><h2>Programme snapshot</h2><p>Current activity across every general training.</p></div></div>
          <div className="general-training-snapshot">
            {[
              ['Upcoming trainings', trainings.filter(item => item.status === 'UPCOMING').length, 'TRAININGS'],
              ['Payments awaiting review', workspaceCounts.payments, 'APPLICATIONS'],
            ].map(([label, count, target]) => <button type="button" key={label} className={count ? 'has-work' : ''} onClick={() => changeWorkspaceView(target)}><strong>{count}</strong><span>{label}</span></button>)}
          </div>
        </section>
      </div>}

      {workspaceView === 'APPLICATIONS' && <section className="assessor-content-panel"><ManageApplications programmeWorkspace /></section>}
      {workspaceView === 'FEEDBACK' && <section className="assessor-content-panel"><FeedbackManagement programmeWorkspace initialTab="responses" responseOnly programmeFilter="NORMAL" /></section>}
      {workspaceView === 'CERTIFICATES' && <section className="assessor-content-panel"><ManageCertificates programmeWorkspace /></section>}

      {workspaceView === 'TRAININGS' && <>
      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search title, trainer, or certificate prefix"
        sort={sort}
        onSortChange={setSort}
        sortOptions={showMoreFilters ? [
          { value: 'DATE_ASC', label: 'Start date: earliest' },
          { value: 'DATE_DESC', label: 'Start date: latest' },
          { value: 'DEADLINE', label: 'Registration closing soon' },
          { value: 'TITLE', label: 'Title: A–Z' },
          { value: 'CREATED_DESC', label: 'Recently created' },
        ] : []}
        onClear={(search || statusFilter !== 'ALL' || modeFilter !== 'ALL' || registrationFilter !== 'ALL' || dateFrom || dateTo || sort !== 'DATE_ASC') ? () => {
          setSearch(''); setStatusFilter('ALL'); setModeFilter('ALL'); setRegistrationFilter('ALL');
          setDateFrom(''); setDateTo(''); setSort('DATE_ASC');
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', 'ALL'); return next; });
        } : null}
        resultCount={visibleTrainings.length}
        totalCount={trainings.length}
      >
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => {
          setStatusFilter(event.target.value);
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', event.target.value); return next; });
        }} aria-label="Filter training status">
          <option value="ALL">All statuses</option>
          <option value="UPCOMING">Upcoming</option>
          <option value="ONGOING">Ongoing</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select className="form-input data-toolbar-select" value={modeFilter} onChange={event => setModeFilter(event.target.value)} aria-label="Filter training mode">
          <option value="ALL">All modes</option>
          <option value="ONLINE">Online</option>
          <option value="OFFLINE">Offline</option>
          <option value="HYBRID">Hybrid</option>
        </select>
        <select className="form-input data-toolbar-select" value={registrationFilter} onChange={event => setRegistrationFilter(event.target.value)} aria-label="Filter registration status">
          <option value="ALL">All registration</option>
          <option value="OPEN">Open</option>
          <option value="CLOSING">Closing within 48 hours</option>
          <option value="CLOSED">Closed</option>
        </select>
        <button className={`btn btn-secondary btn-sm data-toolbar-more ${showMoreFilters ? 'active' : ''}`} type="button" aria-expanded={showMoreFilters} onClick={() => setShowMoreFilters(value => !value)}><SlidersHorizontal size={15}/> More filters <ChevronDown size={14}/></button>
        {showMoreFilters && <>
          <label className="data-toolbar-date"><span>From</span><input className="form-input data-toolbar-select" type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} aria-label="Training date from" /></label>
          <label className="data-toolbar-date"><span>To</span><input className="form-input data-toolbar-select" type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} aria-label="Training date to" /></label>
        </>}
      </DataToolbar>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Title</th><th>Mode</th><th>Date</th><th>Price</th><th>Capacity</th><th>Status</th><th>Trainer</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {visibleTrainings.map(t => (
              <tr
                key={t.id}
                className="training-admin-row"
                tabIndex={0}
                aria-label={`Manage ${t.title}`}
                onClick={event => {
                  if (event.target.closest('a, button, input, select, textarea')) return;
                  navigate(`/dashboard/admin/trainings/${t.id}`);
                }}
                onKeyDown={event => {
                  if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
                  event.preventDefault();
                  navigate(`/dashboard/admin/trainings/${t.id}`);
                }}
              >
                <td style={{ fontSize: '0.875rem', maxWidth: 240 }}><TrainingTitle training={t} /></td>
                <td><Badge value={t.mode} type="mode" /></td>
                <td style={{ fontSize: '0.8125rem' }}>
                  {formatDate(t.trainingDate, t.timezone)}
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>{t.timezone}</div>
                </td>
                <td style={{ fontWeight: 700 }}>
                  <div>{formatCurrency(t.price, 'INR')}</div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{Number(t.priceUSD) > 0 ? formatCurrency(t.priceUSD, 'USD') : 'USD not configured'}</div>
                </td>
                <td style={{ fontSize: '0.875rem' }}>{t.capacity}</td>
                <td><Badge value={t.status} /></td>
                <td style={{ fontSize: '0.8125rem' }}>
                  {t.trainerAssignments?.length ? (
                    t.trainerAssignments.map(assignment => (
                      <div key={assignment.id || assignment.trainer.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{assignment.trainer.firstName} {assignment.trainer.lastName}</span>
                        {['UPCOMING', 'ONGOING'].includes(t.status) && (
                          <button
                            className="btn-icon"
                            style={{ width: 26, height: 26, color: 'var(--rose)' }}
                            title={`Remove ${assignment.trainer.firstName} ${assignment.trainer.lastName}`}
                            aria-label={`Remove ${assignment.trainer.firstName} ${assignment.trainer.lastName} from ${t.title}`}
                            onClick={() => {
                              setRemoveTrainerReason('');
                              setRemoveTrainerTarget({ training: t, assignment });
                            }}
                          >
                            <UserMinus size={13} />
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <div style={{ color: 'var(--text-muted)' }}>Not assigned</div>
                  )}
                  {t.pendingTrainerInvitations?.map(invitation => (
                    <div key={invitation.id} style={{ color: 'var(--amber)', fontSize: '0.72rem', marginTop: 3 }}>
                      Pending: {invitation.trainer.firstName} {invitation.trainer.lastName}
                    </div>
                  ))}
                </td>
                <td>
                  <div className="training-row-actions">
                    <Link className="btn btn-primary btn-sm" aria-label={`Manage ${t.title}`} to={`/dashboard/admin/trainings/${t.id}`}>Manage</Link>
                    <button className="btn btn-secondary btn-sm" type="button" disabled={t.status === 'CANCELLED'} onClick={() => openEdit(t)}>Edit</button>
                    {t.status !== 'CANCELLED' && t.status !== 'COMPLETED' && (
                      <button
                        className="btn-icon"
                        title={t._count?.applications > 0 ? 'Cancel training' : 'Delete training'}
                        style={{ color: 'var(--rose)' }}
                        onClick={() => setDeleteTarget(t)}
                      >
                        {t._count?.applications > 0 ? <Ban size={14} /> : <Trash2 size={14} />}
                      </button>
                    )}
                    {isSuperAdmin && t.status === 'CANCELLED' && new Date(t.endTime) > new Date() && (
                      <button
                        className="btn-icon"
                        title="Uncancel training"
                        style={{ color: 'var(--emerald)' }}
                        onClick={() => setUncancelTarget(t)}
                      >
                        <RotateCcw size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}

      {/* Create / Edit Modal */}
      <Modal
        open={!!modal}
        onClose={closeTrainingModal}
        title={modal === 'create' ? 'Create Training' : 'Edit Training'}
        size="lg"
        closeOnBackdrop={false}
        closeOnEscape={false}
      >
        {modal !== 'create' && editLifecycle !== 'REGISTRATION_OPEN' && (
          <div className="card" style={{ padding: 12, marginBottom: 16, color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
            {editLifecycle === 'COMPLETED'
              ? isSuperAdmin
                ? 'This training is completed. Historical dates, prices, mode, and timezone are locked. You may correct text, meeting-link records, certificate prefix (before issuance), capacity, and directly add trainers who taught the training.'
                : 'This training is completed. You may correct its title and description, change capacity, and directly add trainers who taught the training.'
              : editLifecycle === 'ONGOING'
                ? 'This training is ongoing. You may update operational details, extend the end time, manage trainers, and change capacity.'
                : 'Registration has closed. Commercial settings are locked; operational details, rescheduling, trainer assignments, registration reopening, and capacity remain available.'}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {[['title','Title','text'],['certificatePrefix','Certificate Prefix','text']].map(([name,label,type]) => (
            <div key={name} className="form-group" style={{ gridColumn: name === 'title' ? 'span 2' : 'auto' }}>
              <label className="form-label">{label}</label>
              <input className="form-input" type={type} name={name} value={form[name]} onChange={onChange} disabled={!canEdit(name)} />
              {name === 'certificatePrefix' && <span style={{ color: 'var(--text-muted)', fontSize: '.75rem', marginTop: 5 }}>
                Used at the start of every certificate number for this training. Example: ISO-LEAD-2026-A1B2C3D4E5.
              </span>}
            </div>
          ))}
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label">Description</label>
            <textarea className="form-input" name="description" value={form.description} onChange={onChange} disabled={!canEdit('description')} />
          </div>
          <div className="form-group">
            <label className="form-label">Mode</label>
            <select className="form-input" name="mode" value={form.mode} onChange={onChange} disabled={!canEdit('mode')}>
              {['ONLINE','OFFLINE','HYBRID'].map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <label className="form-label" style={{ margin: 0 }}>Trainer Invitations & Compensation</label>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!canEdit('trainerOffers')}
                onClick={() => setForm(previous => ({ ...previous, trainerOffers: [...previous.trainerOffers, emptyTrainerOffer()] }))}>
                <Plus size={14} /> Add Trainer
              </button>
            </div>
            {form.trainerOffers.map((offer, index) => (
              <div key={`${index}-${offer.accepted ? 'accepted' : 'pending'}`} className="card" style={{ padding: 12, marginBottom: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 190px auto', gap: 10, alignItems: 'end' }}>
                  <div className="form-group">
                    <label className="form-label">Trainer {index + 1}{offer.accepted ? ' (accepted)' : ''}</label>
                    <TrainerCombobox
                      trainers={trainers.filter(trainer => !form.trainerOffers.some((item, itemIndex) => itemIndex !== index && String(item.trainerId) === String(trainer.id)))}
                      value={offer.trainerId}
                      disabled={!canEdit('trainerOffers') || offer.accepted}
                      onChange={trainerId => setForm(previous => ({
                        ...previous,
                        trainerOffers: previous.trainerOffers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, trainerId, offeredAmount: trainerId === item.trainerId ? item.offeredAmount : '' } : item
                        ),
                      }))}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Offer (₹)</label>
                    <input className="form-input" type="number" min="0.01" step="0.01"
                      value={offer.offeredAmount} disabled={!canEdit('trainerOffers') || offer.accepted}
                      onChange={event => setForm(previous => ({
                        ...previous,
                        trainerOffers: previous.trainerOffers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, offeredAmount: event.target.value } : item
                        ),
                      }))} />
                  </div>
                  <button type="button" className="btn-icon" title="Remove trainer"
                    disabled={!canEdit('trainerOffers') || offer.accepted || form.trainerOffers.length === 1}
                    onClick={() => setForm(previous => ({ ...previous, trainerOffers: previous.trainerOffers.filter((_, itemIndex) => itemIndex !== index) }))}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
              {editLifecycle === 'COMPLETED'
                ? 'New trainers added to a completed training are assigned immediately without approval. Their compensation appears as due in both payment tabs.'
                : 'Each trainer receives a separate request and independently accepts or rejects their own compensation offer.'}
            </span>
          </div>
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label">Training Timezone</label>
            <select className="form-input" name="timezone" value={form.timezone} onChange={onChange} disabled={!canEdit('timezone')}>
              {TIMEZONES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
              Dates and times below are interpreted in this timezone.
            </span>
          </div>
          <div className="form-group">
            <label className="form-label">Start Date & Time</label>
            <input className="form-input" type="datetime-local" name="startTime"
              value={form.startTime} onChange={onChange} disabled={!canEdit('startTime')} />
          </div>
          <div className="form-group">
            <label className="form-label">End Date & Time</label>
            <input className="form-input" type="datetime-local" name="endTime"
              value={form.endTime} min={form.startTime || undefined} onChange={onChange} disabled={!canEdit('endTime')} />
          </div>
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label">Meeting Link (optional)</label>
            <input className="form-input" type="url" name="meetingLink"
              value={form.meetingLink} onChange={onChange} placeholder="https://..." disabled={!canEdit('meetingLink')} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
              The same link is used throughout the complete training date range.
            </span>
          </div>
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label">Registration Deadline (Date & Time)</label>
            <input className="form-input" type="datetime-local" name="registrationDeadline" value={form.registrationDeadline} onChange={onChange} disabled={!canEdit('registrationDeadline')} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
              Registration closes at this exact time in the selected timezone, before the training begins.
            </span>
          </div>
          <div className="form-group">
            <label className="form-label">Price (₹)</label>
            <input className="form-input" type="number" name="price" value={form.price} onChange={onChange} min="0" disabled={!canEdit('price')} />
          </div>
          <div className="form-group">
            <label className="form-label">International Price (US$, optional)</label>
            <input className="form-input" type="number" name="priceUSD" value={form.priceUSD} onChange={onChange} min="0" step="0.01" disabled={!canEdit('priceUSD')} />
            <span style={{ color: 'var(--text-muted)', fontSize: '.75rem' }}>Leave blank if this training should not accept USD payments.</span>
          </div>
          <div className="form-group">
            <label className="form-label">Capacity</label>
            <input className="form-input" type="number" name="capacity" value={form.capacity} onChange={onChange} min="1" />
          </div>
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label">Training Image (optional)</label>
            <div
              style={{ border: '1px dashed var(--border)', borderRadius: 'var(--radius-md)', padding: 16 }}
              onDragOver={event => { if (canEdit('imageUrl')) event.preventDefault(); }}
              onDrop={event => {
                if (!canEdit('imageUrl')) return;
                event.preventDefault();
                prepareSelectedTrainingImage(event.dataTransfer.files?.[0]);
              }}
            >
              <input id="training-image-upload" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" hidden onChange={selectTrainingImage} disabled={!canEdit('imageUrl')} />
              {imagePreview ? (
                <img src={imagePreview} alt="Training preview" style={{ display: 'block', width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 10, marginBottom: 12 }} />
              ) : <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 22 }}>Drag an image here or choose one from your computer</div>}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label htmlFor="training-image-upload" className={`btn btn-secondary btn-sm ${!canEdit('imageUrl') ? 'disabled' : ''}`}>{imagePreview ? 'Replace Image' : 'Choose Image'}</label>
                {imagePreview && canEdit('imageUrl') && <button type="button" className="btn btn-danger btn-sm" onClick={removeSelectedImage}>Remove Image</button>}
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '.75rem', textAlign: 'center', marginTop: 10 }}>
                JPG, PNG, WebP, or PDF up to 10 MB. For PDFs, the first page is converted to an image.
              </p>
            </div>
          </div>
          {modal !== 'create' && editLifecycle !== 'REGISTRATION_OPEN' && (
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label">Reason for post-deadline change *</label>
              <textarea
                className="form-input"
                name="editReason"
                value={form.editReason}
                onChange={onChange}
                maxLength={1000}
                placeholder="Explain why this training record needs to be changed."
              />
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
                The reason and changed values are recorded in the Super Admin audit log.
              </span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button className="btn btn-primary" onClick={handleSave} disabled={submitting}>{submitting ? <InlineLoader /> : 'Save Training'}</button>
        </div>
      </Modal>

      {/* Delete / Cancel Confirm */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?._count?.applications > 0 ? 'Cancel Training' : 'Delete Training'}
      >
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
          {deleteTarget?._count?.applications > 0 ? (
            <>Cancel <strong style={{ color: 'var(--text-primary)' }}>{deleteTarget?.title}</strong>? It has {deleteTarget?._count?.applications} registered applicant{deleteTarget?._count?.applications === 1 ? '' : 's'}. Cancellation will block further registrations and hide it from the public training pages, while preserving it in your admin records.</>
          ) : (
            <>Delete <strong style={{ color: 'var(--text-primary)' }}>{deleteTarget?.title}</strong>? This action cannot be undone.</>
          )}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={handleDelete}>
            {deleteTarget?._count?.applications > 0 ? 'Cancel Training' : 'Delete'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!uncancelTarget}
        onClose={() => setUncancelTarget(null)}
        title="Uncancel Training"
      >
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
          Restore <strong style={{ color: 'var(--text-primary)' }}>{uncancelTarget?.title}</strong>? It will become active again and will appear to eligible users if its registration deadline has not passed.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={() => setUncancelTarget(null)} disabled={submitting}>Keep Cancelled</button>
          <button className="btn btn-primary" onClick={handleUncancel} disabled={submitting}>
            {submitting ? <InlineLoader /> : 'Uncancel Training'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!removeTrainerTarget}
        onClose={() => {
          if (!removingTrainer) {
            setRemoveTrainerTarget(null);
            setRemoveTrainerReason('');
          }
        }}
        title="Remove Accepted Trainer"
      >
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Remove <strong style={{ color: 'var(--text-primary)' }}>
            {removeTrainerTarget?.assignment?.trainer?.firstName} {removeTrainerTarget?.assignment?.trainer?.lastName}
          </strong> from <strong style={{ color: 'var(--text-primary)' }}>
            {removeTrainerTarget?.training?.title}
          </strong>?
        </p>
        <div className="card" style={{ padding: 12, marginBottom: 16, color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
          The trainer will immediately lose access to this training. Their unpaid payout obligation will be removed.
          Removal is blocked if the trainer has already been paid.
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="remove-trainer-reason">Removal reason *</label>
          <textarea
            id="remove-trainer-reason"
            className="form-input"
            value={removeTrainerReason}
            onChange={event => setRemoveTrainerReason(event.target.value)}
            maxLength={1000}
            placeholder="Explain why this accepted trainer is being removed."
          />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button className="btn btn-secondary" disabled={removingTrainer} onClick={() => {
            setRemoveTrainerTarget(null);
            setRemoveTrainerReason('');
          }}>Keep Trainer</button>
          <button className="btn btn-danger" disabled={removingTrainer || !removeTrainerReason.trim()} onClick={handleRemoveTrainer}>
            {removingTrainer ? <InlineLoader /> : 'Remove Trainer'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
