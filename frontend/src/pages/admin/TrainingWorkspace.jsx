import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  MapPin,
  MessageSquare,
  Pencil,
  Presentation,
  Users,
  Video,
} from 'lucide-react';
import api from '../../api/axios';
import Badge from '../../components/ui/Badge';
import Loader from '../../components/ui/Loader';
import LoadError from '../../components/ui/LoadError';
import NotificationCountBadge from '../../components/ui/NotificationCountBadge';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import ManageApplications from './ManageApplications';
import ManageCertificates from './ManageCertificates';
import FeedbackManagement from './FeedbackManagement';

const VIEWS = [
  ['overview', 'Overview', Presentation],
  ['applications', 'Applications & Payments', Users],
  ['feedback', 'Feedback', MessageSquare],
  ['certificates', 'Certificates', Award],
];

export default function TrainingWorkspace() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedView = searchParams.get('view');
  const normalizedView = ['participants', 'payments'].includes(requestedView) ? 'applications' : requestedView;
  const view = VIEWS.some(item => item[0] === normalizedView) ? normalizedView : 'overview';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const changed = event => {
      if (/applications|payments|certificates|feedback|trainings/.test(event.detail?.url || '')) setRefresh(value => value + 1);
    };
    window.addEventListener('iqas:data-changed', changed);
    return () => window.removeEventListener('iqas:data-changed', changed);
  }, []);

  useEffect(() => {
    let active = true;
    setError('');
    const options = { params: { trainingId: id } };
    Promise.all([
      api.get('/v1/trainings/admin', options),
      api.get('/v1/applications', options),
      api.get('/payments', options),
      api.get('/certificates', options),
    ]).then(([trainingResult, applicationResult, paymentResult, certificateResult]) => {
      if (!active) return;
      const trainings = trainingResult.data.data;
      const allApplications = applicationResult.data.data;
      const allPayments = paymentResult.data.data;
      const allCertificates = certificateResult.data.data;
      const training = trainings.find(item => String(item.id) === String(id));
      const applications = allApplications.filter(item => String(item.trainingId || item.training?.id) === String(id));
      const payments = allPayments.filter(item => String(item.application?.trainingId || item.application?.training?.id) === String(id));
      const certificates = allCertificates.filter(item => String(item.application?.trainingId || item.application?.training?.id) === String(id));
      setData({ training, applications, payments, certificates });
    }).catch(error => active && setError(error.response?.data?.message || 'Unable to load the training records.')).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id, refresh]);

  const metrics = useMemo(() => {
    if (!data) return {};
    return {
      pendingPayments: data.payments.filter(payment => payment.status === 'PENDING').length,
      approvedPayments: data.payments.filter(payment => payment.status === 'SUCCESS').length,
      certificates: data.certificates.filter(certificate => certificate.status === 'VALID').length,
      feedbackPending: data.applications.filter(application => application.status === 'APPROVED'
        && data.training?.status === 'COMPLETED'
        && application.feedbackRequired !== false
        && !application.feedback
        && !application.feedbackSubmissions?.length).length,
      certificatePending: data.applications.filter(application => application.status === 'APPROVED'
        && data.training?.status === 'COMPLETED'
        && (application.feedbackRequired === false || application.feedback || application.feedbackSubmissions?.length)
        && !application.certificates?.length).length,
    };
  }, [data]);

  if (loading) return <Loader />;
  if (error) return <LoadError message={error} onRetry={() => setRefresh(value => value + 1)}/>;
  if (!data?.training) return <div className="empty-state"><h2>Training not found</h2><p>This training may have been removed.</p><Link className="btn btn-secondary" to="/dashboard/admin/trainings">Back to Trainings</Link></div>;
  const training = data.training;

  const selectView = nextView => setSearchParams(previous => {
    const next = new URLSearchParams(previous);
    next.set('view', nextView);
    return next;
  });

  return (
    <div className="training-workspace-page">
      <Link className="training-workspace-back" to="/dashboard/admin/trainings"><ArrowLeft size={15} /> All trainings</Link>
      <header className="training-workspace-header">
        <div>
          <div className="training-workspace-badges"><Badge value={training.status} /><Badge value={training.mode} type="mode" /></div>
          <h1>{training.title}</h1>
          <p>{formatDateTime(training.startTime, training.timezone)} · {training.timezone}</p>
        </div>
        <Link className="btn btn-secondary" to={`/dashboard/admin/trainings?edit=${training.id}`}><Pencil size={15} /> Edit training</Link>
      </header>
      <nav className="training-workspace-tabs" aria-label="Training workspace sections">
        {VIEWS.map(([key, label, Icon]) => {
          const attention = key === 'applications' ? metrics.pendingPayments
              : key === 'feedback' ? metrics.feedbackPending
                : key === 'certificates' ? metrics.certificatePending
                  : 0;
          return <button key={key} type="button" className={view === key ? 'active' : ''} onClick={() => selectView(key)}><Icon size={17} /> {label}<NotificationCountBadge count={attention} /></button>;
        })}
      </nav>

      {view === 'overview' && <section className="training-workspace-overview">
        <div className="training-workspace-grid">
          <article className="card training-workspace-details">
            <div className="section-header"><span className="section-title">Training details</span></div>
            <dl>
              <div><dt><CalendarDays size={15} /> Starts</dt><dd>{formatDateTime(training.startTime, training.timezone)}</dd></div>
              <div><dt><Clock3 size={15} /> Ends</dt><dd>{formatDateTime(training.endTime, training.timezone)}</dd></div>
              <div><dt><Clock3 size={15} /> Registration closes</dt><dd>{formatDateTime(training.registrationDeadline, training.timezone)}</dd></div>
              {training.location && <div><dt><MapPin size={15} /> Location</dt><dd>{training.location}</dd></div>}
              <div><dt><Video size={15} /> Mode and access</dt><dd>{training.mode} · {training.timezone}{training.meetingLink && <> · <a href={training.meetingLink} target="_blank" rel="noreferrer">Open meeting</a></>}</dd></div>
              <div><dt><Users size={15} /> Assigned trainers</dt><dd>{training.trainerAssignments?.length ? training.trainerAssignments.map(assignment => `${assignment.trainer.firstName} ${assignment.trainer.lastName}`).join(', ') : 'Not assigned'}</dd></div>
              <div><dt><CreditCard size={15} /> India fee</dt><dd>{formatCurrency(training.price, 'INR')}</dd></div>
              {Number(training.priceUSD) > 0 && <div><dt><CreditCard size={15} /> International fee</dt><dd>{formatCurrency(training.priceUSD, 'USD')}</dd></div>}
            </dl>
          </article>
          <article className="card training-workspace-next">
            <div className="section-header"><span className="section-title">Operational readiness</span></div>
            {[
              [training.trainerAssignments?.length > 0, 'Trainer assigned'],
              [training.meetingLink || training.mode === 'OFFLINE', training.mode === 'OFFLINE' ? 'Offline delivery selected' : 'Meeting link configured'],
              [metrics.pendingPayments === 0, metrics.pendingPayments ? `${metrics.pendingPayments} payment${metrics.pendingPayments === 1 ? '' : 's'} awaiting review` : 'Payments reviewed'],
            ].map(([ready, label]) => <div key={label} className={ready ? 'ready' : 'attention'}>{ready ? <CheckCircle2 size={17} /> : <Clock3 size={17} />}<span>{label}</span></div>)}
            <div className="training-workspace-revenue"><span>Verified payment records</span><strong>{metrics.approvedPayments}</strong></div>
          </article>
        </div>
        {(metrics.pendingPayments > 0 || metrics.certificatePending > 0) && <article className="card training-workspace-actions">
          <div><span className="section-title">Next actions</span><p className="text-muted">The most useful next step based on the current records.</p></div>
          <div>
            {metrics.pendingPayments > 0 && <button className="btn btn-secondary btn-sm" type="button" onClick={() => selectView('payments')}>Review {metrics.pendingPayments} payment{metrics.pendingPayments === 1 ? '' : 's'}</button>}
            {metrics.certificatePending > 0 && <button className="btn btn-primary btn-sm" type="button" onClick={() => selectView('certificates')}>Prepare {metrics.certificatePending} certificate{metrics.certificatePending === 1 ? '' : 's'}</button>}
          </div>
        </article>}
      </section>}

      {view === 'applications' && <ManageApplications initialTrainingId={Number(id)} trainingContext={training} embedded />}
      {view === 'certificates' && <ManageCertificates initialTrainingId={Number(id)} trainingContext={training} embedded />}
      {view === 'feedback' && <FeedbackManagement initialTab="responses" initialTrainingId={Number(id)} embedded />}
    </div>
  );
}
