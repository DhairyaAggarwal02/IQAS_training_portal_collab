import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, BookOpen, CalendarDays, CheckCircle2, Clock3, FileDown, MessageSquare, Upload, Video } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import { formatDate, formatCurrency } from '../../utils/formatters';
import PaymentQrPanel from '../../components/payment/PaymentQrPanel';
import DataToolbar from '../../components/ui/DataToolbar';
import { useAuth } from '../../context/AuthContext';

const PAYMENT_METHODS = ['UPI', 'NET_BANKING'];
const journeyFor = application => {
  const applicationApproved = application.status === 'APPROVED';
  const applicationRejected = application.status === 'REJECTED';
  const paymentComplete = application.paymentWaived
    || application.paymentSummary?.fullyPaid
    || application.paymentSummary?.state === 'PAID'
    || Number(application.paymentSummary?.fee || 0) === 0;
  const trainingCompleted = application.training?.lifecycleStatus === 'COMPLETED';
  const feedbackComplete = application.feedbackStatus === 'COMPLETED' || application.feedbackStatus === 'NOT_REQUIRED';
  const certificateComplete = Boolean(application.certificate) && feedbackComplete;
  return [
    { id: 'application', label: 'Application', complete: !applicationRejected, current: false, failed: applicationRejected },
    { id: 'payment', label: 'Payment', complete: paymentComplete, current: !applicationRejected && !paymentComplete },
    { id: 'registered', label: 'Registered', complete: applicationApproved, current: paymentComplete && !applicationApproved && !applicationRejected },
    { id: 'training', label: 'Training', complete: trainingCompleted, current: applicationApproved && paymentComplete && !trainingCompleted },
    { id: 'feedback', label: 'Feedback', complete: trainingCompleted && feedbackComplete, current: trainingCompleted && !feedbackComplete },
    { id: 'certificate', label: 'Certificate', complete: certificateComplete, current: trainingCompleted && feedbackComplete && !certificateComplete },
  ];
};

export default function MyApplications() {
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState(null);
  const [form, setForm] = useState({ paymentMethod: 'UPI', transactionId: '', screenshot: null });
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sort, setSort] = useState('DATE_DESC');
  const [selectedSteps, setSelectedSteps] = useState({});
  const [feedbackTarget, setFeedbackTarget] = useState(null);
  const [feedbackForm, setFeedbackForm] = useState(null);
  const [feedbackAnswers, setFeedbackAnswers] = useState({});
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const toast = useToast();

  const load = () => {
    setLoading(true);
    api.get('/v1/applications/my').then(res => setApplications(res.data.data)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const visibleApplications = useMemo(() => {
    const query = search.trim().toLowerCase();
    return applications
      .filter(application => !query || [
        application.training?.title,
        application.applicationNumber,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .filter(application => statusFilter === 'ALL'
        || application.status === statusFilter
        || application.paymentSummary?.state === statusFilter)
      .sort((first, second) => sort === 'DATE_ASC'
        ? new Date(first.training?.startTime) - new Date(second.training?.startTime)
        : new Date(second.training?.startTime) - new Date(first.training?.startTime));
  }, [applications, search, statusFilter, sort]);

  const handlePayment = async () => {
    if (!form.transactionId || !form.screenshot) { toast.error('Transaction ID and screenshot are required.'); return; }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('applicationId', payModal.id);
      fd.append('paymentMethod', form.paymentMethod);
      fd.append('transactionId', form.transactionId);
      fd.append('screenshot', form.screenshot);
      await api.post('/payments', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Payment submitted successfully!');
      setPayModal(null);
      setForm({ paymentMethod: 'UPI', transactionId: '', screenshot: null });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openFeedback = async application => {
    setFeedbackTarget(application);
    setFeedbackForm(null);
    setFeedbackAnswers({});
    setFeedbackLoading(true);
    try {
      const response = await api.get(`/feedback/applications/${application.id}`);
      setFeedbackForm(response.data.data.form);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load the feedback form.');
      setFeedbackTarget(null);
    } finally {
      setFeedbackLoading(false);
    }
  };

  const submitFeedback = async () => {
    setSubmitting(true);
    try {
      await api.post(`/feedback/applications/${feedbackTarget.id}`, {
        answers: feedbackForm.questions.map(question => ({ questionId: question.id, value: feedbackAnswers[question.id] ?? '' })),
      });
      toast.success(user?.accountType === 'ORGANISATION'
        ? 'Feedback submitted for this organisation registration.'
        : 'Feedback submitted.');
      setFeedbackTarget(null);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">My Trainings</h1>
          <p className="page-subtitle">See each registration, payment, training, and certificate in one journey</p>
        </div>
        <Link to="/trainings" className="btn btn-primary btn-sm"><BookOpen size={15} /> Browse Trainings</Link>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search training or application number"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'DATE_DESC', label: 'Training date: latest' },
          { value: 'DATE_ASC', label: 'Training date: earliest' },
        ]}
        onClear={() => { setSearch(''); setStatusFilter('ALL'); setSort('DATE_DESC'); }}
        resultCount={visibleApplications.length}
        totalCount={applications.length}
      >
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter application or payment status">
          <option value="ALL">All statuses</option>
          <option value="PENDING">Application pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PAYMENT_PENDING">Payment under review</option>
          <option value="PARTIALLY_PAID">Partially paid</option>
          <option value="PAID">Paid</option>
        </select>
      </DataToolbar>

      {applications.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📋</div>
          <div className="empty-title">No applications yet</div>
          <div className="empty-desc">Browse and apply for a training to get started</div>
          <Link to="/trainings" className="btn btn-primary" style={{ marginTop: 16 }}>Browse Trainings</Link>
        </div>
      ) : visibleApplications.length === 0 ? (
        <div className="empty-state"><div className="empty-title">No trainings match these filters</div><div className="empty-desc">Clear the filters or search for another training.</div></div>
      ) : (
        <div className="user-training-list">
          {visibleApplications.map(app => {
            const journey = journeyFor(app);
            const paymentDue = Number(app.paymentSummary?.remaining ?? app.paymentSummary?.fee ?? 0) > 0;
            const selectedStep = selectedSteps[app.id] || journey.find(step => step.current)?.id || journey.findLast(step => step.complete)?.id || 'application';
            const selectedJourneyStep = journey.find(step => step.id === selectedStep);
            return <article className="user-training-card" key={app.id}>
              <div className="user-training-card-head">
                <div><div className="user-training-badges"><Badge value={app.training?.mode} type="mode" /><Badge value={app.training?.lifecycleStatus || app.training?.status} /></div><h2>{app.training?.title}</h2><p><CalendarDays size={15} /> {formatDate(app.training?.trainingDate, app.training?.timezone)} · {app.training?.timezone}</p></div>
                <div className="user-training-reference"><span>Application</span><code>{app.applicationNumber}</code></div>
              </div>
              <div className="user-training-journey" aria-label="Training progress">
                {journey.map((step, index) => <button type="button" key={step.id} aria-pressed={selectedStep === step.id} onClick={() => setSelectedSteps(previous => ({ ...previous, [app.id]: step.id }))} className={`${step.complete ? 'complete' : ''} ${step.current ? 'current' : ''} ${step.failed ? 'failed' : ''} ${selectedStep === step.id ? 'selected' : ''}`}><span>{step.complete ? <CheckCircle2 size={17} /> : step.failed ? '!' : index + 1}</span><small>{step.label}</small></button>)}
              </div>
              <div className={`user-training-step-detail ${selectedJourneyStep?.current ? 'needs-action' : ''}`}>
                <div>
                  <span>{selectedJourneyStep?.current ? 'Next step' : selectedJourneyStep?.complete ? 'Completed' : 'Journey step'}</span>
                  <strong>{selectedJourneyStep?.label}</strong>
                  {selectedStep === 'application' && <p>{app.status === 'REJECTED' ? `Application rejected${app.remarks ? ` — ${app.remarks}` : ''}` : ['ADMIN_LATE', 'SUPER_ADMIN_RETROACTIVE'].includes(app.enrollmentSource) ? `Added by IQAS as a ${app.enrollmentSource === 'ADMIN_LATE' ? 'late' : 'retroactive'} registration.` : app.status === 'APPROVED' ? 'Your application has been approved.' : 'Your application has been submitted for review.'}</p>}
                  {selectedStep === 'payment' && <p>{app.paymentWaived ? 'No payment required — complimentary registration.' : Number(app.paymentSummary?.fee || 0) === 0 ? 'No payment required — this training is free.' : app.paymentSummary?.fullyPaid ? 'Payment has been accepted in full.' : app.paymentSummary?.pending > 0 ? 'Your payment proof is waiting for administrator review.' : 'Submit the required payment to continue registration.'}</p>}
                  {selectedStep === 'registered' && <p>{app.status === 'APPROVED' ? 'Your place in this training is confirmed.' : 'Registration will be confirmed after the required reviews are completed.'}</p>}
                  {selectedStep === 'training' && <p>{app.training?.lifecycleStatus === 'COMPLETED' ? 'The training has been completed.' : app.training?.lifecycleStatus === 'ONGOING' ? 'The training is currently in progress.' : 'Use the access information below when the training begins.'}</p>}
                  {selectedStep === 'feedback' && <p>{app.feedbackStatus === 'NOT_REQUIRED' ? 'No feedback is required for this registration.' : app.feedbackStatus === 'COMPLETED' ? user?.accountType === 'ORGANISATION' ? 'One feedback form was submitted for the entire organisation registration.' : 'Your feedback has been submitted.' : 'Complete the feedback form before IQAS can issue the certificate.'}</p>}
                  {selectedStep === 'certificate' && <p>{app.certificate ? 'Your certificate is available for download.' : app.feedbackStatus === 'REQUIRED' ? 'Complete feedback before the certificate can be issued.' : 'Waiting for IQAS to prepare and issue the certificate.'}</p>}
                </div>
                <div className="user-training-step-actions">
                  {selectedStep === 'payment' && !app.payment && paymentDue && <button className="btn btn-primary btn-sm" onClick={() => { setPayModal(app); setForm({ paymentMethod: 'UPI', transactionId: '', screenshot: null }); }}><Upload size={13} /> Make payment</button>}
                  {selectedStep === 'payment' && app.payment && paymentDue && <Link className="btn btn-primary btn-sm" to="/dashboard/user/payments">View payment</Link>}
                  {selectedStep === 'training' && app.training?.meetingLink && app.training.lifecycleStatus !== 'COMPLETED' && <a className="btn btn-primary btn-sm" href={app.training.meetingLink} target="_blank" rel="noreferrer"><Video size={14} /> Join training</a>}
                  {selectedStep === 'training' && app.training?.materials?.map(material => <a className="btn btn-secondary btn-sm" key={material.id} href={`/api/v1/trainings/${app.training.id}/materials/${material.id}`}><FileDown size={14} /> {material.originalName}</a>)}
                  {selectedStep === 'feedback' && app.feedbackStatus === 'REQUIRED' && app.training?.lifecycleStatus === 'COMPLETED' && <button className="btn btn-primary btn-sm" onClick={() => openFeedback(app)}><MessageSquare size={14} /> Complete feedback</button>}
                  {selectedStep === 'certificate' && app.certificate && <Link className="btn btn-primary btn-sm" to="/dashboard/user/certificates"><Award size={14} /> Open certificate</Link>}
                </div>
              </div>
              <div className="user-training-facts">
                {user?.accountType === 'ORGANISATION' && <div><span><BookOpen size={14} /> Attendees</span><strong>{app.seatCount || app.attendees?.length || 1}</strong></div>}
                <div><span><Award size={14} /> Certificate</span><strong>{app.certificate ? 'Available' : 'Not issued'}</strong></div>
                {app.training?.trainer && <div><span>Trainer</span><strong>{app.training.trainer.firstName} {app.training.trainer.lastName}</strong></div>}
                <div className="user-training-actions">
                  <Link className="btn btn-secondary btn-sm" to={`/trainings/${app.training?.id}`}>Training details <ArrowRight size={14} /></Link>
                  {!app.payment && paymentDue && <button className="btn btn-primary btn-sm" onClick={() => { setPayModal(app); setForm({ paymentMethod: 'UPI', transactionId: '', screenshot: null }); }}><Upload size={12} /> Make payment</button>}
                  {app.payment && paymentDue && <Link className="btn btn-primary btn-sm" to="/dashboard/user/payments">Pay balance</Link>}
                  {app.certificate && <Link className="btn btn-primary btn-sm" to="/dashboard/user/certificates"><Award size={13} /> Certificate</Link>}
                </div>
              </div>
              {['ADMIN_LATE', 'SUPER_ADMIN_RETROACTIVE'].includes(app.enrollmentSource) && <p className="user-training-note"><Clock3 size={15} /> {app.enrollmentSource === 'ADMIN_LATE' ? 'Added as a late enrollment' : 'Added as a retroactive enrollment'}{!app.attendanceConfirmed ? ' · attendance confirmation pending' : ''}</p>}
            </article>;
          })}
        </div>
      )}

      {/* Payment Modal */}
      <Modal open={!!payModal} onClose={() => setPayModal(null)} title="Submit Payment"
        size={form.paymentMethod === 'NET_BANKING' ? 'xl' : 'lg'}>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 4 }}>
          Training: <strong style={{ color: 'var(--text-primary)' }}>{payModal?.training?.title}</strong>
        </p>
        <p style={{ color: 'var(--indigo-light)', fontWeight: 700, fontSize: '1.125rem', marginBottom: 16 }}>
          Total payable: {formatCurrency(payModal?.paymentSummary?.fee, payModal?.currency)}
        </p>
        <div className={`payment-dialog-grid ${form.paymentMethod === 'NET_BANKING' ? 'payment-dialog-grid-bank' : ''}`}>
          <PaymentQrPanel amount={payModal?.paymentSummary?.fee} currency={payModal?.currency} paymentMethod={form.paymentMethod} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Payment Method</label>
            <select className="form-input" value={form.paymentMethod} onChange={e => setForm(p => ({ ...p, paymentMethod: e.target.value }))}>
              {PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Transaction ID / Reference</label>
            <input className="form-input" placeholder="Enter transaction reference number" value={form.transactionId} onChange={e => setForm(p => ({ ...p, transactionId: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Payment Screenshot</label>
            <label className="file-upload">
              <input type="file" accept="image/*" onChange={e => setForm(p => ({ ...p, screenshot: e.target.files[0] }))} />
              <Upload size={20} style={{ margin: '0 auto 8px', color: 'var(--text-muted)', display: 'block' }} />
              <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                {form.screenshot ? form.screenshot.name : 'Click to upload payment screenshot'}
              </div>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button className="btn btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={handlePayment} disabled={submitting || !form.transactionId || !form.screenshot}>
              {submitting ? <InlineLoader /> : 'Submit Payment'}
            </button>
          </div>
          </div>
        </div>
      </Modal>

      <Modal open={!!feedbackTarget} onClose={() => !submitting && setFeedbackTarget(null)} title="Training Feedback" size="lg" closeOnBackdrop={false} closeOnEscape={false}>
        {feedbackLoading ? <Loader /> : feedbackForm && <>
          <p className="text-muted" style={{ marginBottom: 16 }}>
            {user?.accountType === 'ORGANISATION'
              ? `Submit one response for the entire organisation registration in ${feedbackTarget?.training?.title}.`
              : `Share your experience of ${feedbackTarget?.training?.title}.`}
          </p>
          {feedbackForm.questions.map((question, index) => <div className="form-group" style={{ marginTop: index ? 18 : 0 }} key={question.id}>
            <span className="form-label">{index + 1}. {question.prompt}{question.required ? ' *' : ''}</span>
            {question.type === 'STAR_RATING' && <select className="form-input" required={question.required} value={feedbackAnswers[question.id] || ''} onChange={event => setFeedbackAnswers(previous => ({ ...previous, [question.id]: Number(event.target.value) }))}><option value="">Select rating</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} star{value === 1 ? '' : 's'}</option>)}</select>}
            {question.type === 'SINGLE_CHOICE' && <select className="form-input" required={question.required} value={feedbackAnswers[question.id] || ''} onChange={event => setFeedbackAnswers(previous => ({ ...previous, [question.id]: event.target.value }))}><option value="">Choose an option</option>{question.options.map(option => <option key={option} value={option}>{option}</option>)}</select>}
            {question.type === 'SHORT_PARAGRAPH' && <><textarea className="form-input" rows="4" required={question.required} value={feedbackAnswers[question.id] || ''} onChange={event => setFeedbackAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} /><small className="text-muted">{String(feedbackAnswers[question.id] || '').trim().split(/\s+/).filter(Boolean).length}/100 words</small></>}
          </div>)}
          <div className="modal-footer">
            <button className="btn btn-secondary" disabled={submitting} onClick={() => setFeedbackTarget(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={submitting} onClick={submitFeedback}>{submitting ? <InlineLoader /> : 'Submit Feedback'}</button>
          </div>
        </>}
      </Modal>
    </div>
  );
}
