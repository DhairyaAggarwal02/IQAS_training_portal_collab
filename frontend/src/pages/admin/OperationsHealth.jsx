import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, MailWarning, ShieldX } from 'lucide-react';
import api from '../../api/axios';
import Loader from '../../components/ui/Loader';
import Badge from '../../components/ui/Badge';
import { formatDateTime } from '../../utils/formatters';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';

export default function OperationsHealth() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('email');
  const [testEmail, setTestEmail] = useState('');
  const toast = useToast();
  const { isSuperAdmin } = useAuth();
  const load = () => api.get('/v1/operations').then(response => setData(response.data.data));
  useEffect(() => { load().catch(() => toast.error('Unable to load operational health.')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resolve = async id => { await api.patch(`/v1/operations/events/${id}/resolve`); load(); };
  const unsuppress = async id => { await api.delete(`/v1/operations/suppressions/${id}`); toast.success('Address can receive email again.'); load(); };
  const sendTest = async event => {
    event.preventDefault();
    const response = await api.post('/v1/operations/test-email', { email: testEmail });
    if (response.data.data.queued) toast.success(`Test email queued for ${testEmail}.`);
    else if (response.data.data.sent) toast.success(`Test email sent to ${testEmail}.`);
    else toast.warning(`Test email was not sent: ${response.data.data.skippedReason}.`);
    load();
  };
  if (!data) return <Loader />;
  return <div>
    <div className="page-header"><p className="eyebrow">Reliability</p><h1 className="page-title">Delivery & system health</h1><p className="page-subtitle">See failures before users report them and stop repeated email bounces.</p></div>
    <div className="stats-grid">
      <div className="stat-card"><AlertTriangle size={20} /><span>Unresolved errors</span><strong>{data.counts.unresolvedErrors}</strong></div>
      <div className="stat-card"><MailWarning size={20} /><span>Failed deliveries</span><strong>{data.counts.failedEmail}</strong></div>
      <div className="stat-card"><ShieldX size={20} /><span>Suppressed addresses</span><strong>{data.counts.suppressed}</strong></div>
      <div className="stat-card"><Activity size={20} /><span>Queued work</span><strong>{data.counts.pendingJobs}</strong></div>
    </div>
    <div className="tabs" role="tablist">
      {['email', 'jobs', 'suppression', 'system'].map(value => <button key={value} className={`tab ${tab === value ? 'active' : ''}`} onClick={() => setTab(value)}>{value === 'suppression' ? 'Suppression list' : value === 'system' ? 'System events' : value === 'jobs' ? 'Background work' : 'Email delivery'}</button>)}
    </div>
    {tab === 'email' && <><form className="inline-test-email" onSubmit={sendTest}><label><span>Send a test before important communications</span><input className="form-input" type="email" required placeholder="you@company.com" value={testEmail} onChange={event => setTestEmail(event.target.value)} /></label><button className="btn btn-primary">Send test</button></form><div className="table-container"><table><thead><tr><th>Recipient</th><th>Subject</th><th>Status</th><th>Time</th><th>Details</th></tr></thead><tbody>{data.deliveries.map(item => <tr key={item.id}><td>{item.recipient}</td><td>{item.subject}</td><td><Badge value={item.status} /></td><td>{formatDateTime(item.createdAt)}</td><td>{item.failureReason || '—'}</td></tr>)}</tbody></table>{!data.deliveries.length && <div className="empty-state"><CheckCircle2 /><h3>No email activity yet</h3><p>Delivery attempts will appear here.</p></div>}</div></>}
    {tab === 'jobs' && <div className="table-container"><table><thead><tr><th>Work</th><th>Status</th><th>Attempts</th><th>Created</th><th>Details</th></tr></thead><tbody>{data.jobs.map(item => <tr key={item.id}><td>{item.type === 'EMAIL' ? 'Email delivery' : item.type}</td><td><Badge value={item.status} /></td><td>{item.attempts} / {item.maxAttempts}</td><td>{formatDateTime(item.createdAt)}</td><td>{item.lastError || '—'}</td></tr>)}</tbody></table>{!data.jobs.length && <div className="empty-state"><CheckCircle2 /><h3>No background work yet</h3><p>Queued operations will appear here.</p></div>}</div>}
    {tab === 'suppression' && <div className="table-container"><table><thead><tr><th>Address</th><th>Reason</th><th>Source</th><th>Added</th><th></th></tr></thead><tbody>{data.suppressions.map(item => <tr key={item.id}><td>{item.email}</td><td>{item.reason}</td><td>{item.source || '—'}</td><td>{formatDateTime(item.createdAt)}</td><td>{isSuperAdmin ? <button className="btn btn-secondary btn-sm" onClick={() => unsuppress(item.id)}>Allow again</button> : '—'}</td></tr>)}</tbody></table></div>}
    {tab === 'system' && <div className="table-container"><table><thead><tr><th>Level</th><th>Source</th><th>Message</th><th>Time</th><th></th></tr></thead><tbody>{data.events.map(item => <tr key={item.id}><td><Badge value={item.level} /></td><td>{item.source}</td><td>{item.message}</td><td>{formatDateTime(item.createdAt)}</td><td>{item.resolvedAt ? <span className="text-muted">Resolved</span> : <button className="btn btn-secondary btn-sm" onClick={() => resolve(item.id)}>Resolve</button>}</td></tr>)}</tbody></table></div>}
  </div>;
}
