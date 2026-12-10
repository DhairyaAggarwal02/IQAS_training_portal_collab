import { useEffect, useState } from 'react';
import api from '../../api/axios';

const label = status => ({ SENT: 'SMTP accepted', QUEUED: 'Queued / retrying', FAILED: 'Sending failed', BOUNCED: 'Recipient rejected', SKIPPED: 'Not sent' }[status] || status);
export default function ParticipantSupport({ user }) {
  const [delivery, setDelivery] = useState(null);
  const [portal, setPortal] = useState('USER');
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [session, setSession] = useState(null);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const base = `/v1/auth/support/users/${user.id}`;
  const load = async () => { const response = await api.get(`${base}/deliveries`); setDelivery(response.data.data); };
  useEffect(() => { let cancelled = false; api.get(`${base}/deliveries`).then(response => { if (!cancelled) setDelivery(response.data.data); }).catch(err => { if (!cancelled) setError(err.response?.data?.message || 'Unable to load support tools.'); }); return () => { cancelled = true; }; }, [base]);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => { setSession(null); setView(null); setMessage('Support access expired.'); }, Math.max(0, new Date(session.expiresAt).getTime() - Date.now()));
    return () => { clearTimeout(timer); api.post(`/v1/auth/support/sessions/${session.id}/end`).catch(() => {}); };
  }, [session]);
  const action = async callback => {
    setBusy(true); setError(''); setMessage('');
    try { await callback(); } catch (err) { setError(err.response?.data?.message || 'Unable to complete this action.'); }
    finally { setBusy(false); }
  };
  if (session && view) return <section className="card" style={{ marginTop: 16 }}>
    <div role="status" style={{ padding: 16, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8 }}><strong>Read-only support access · {view.name}</strong><p>You are viewing this account as an administrator. Access is audited and expires at {new Date(view.expiresAt).toLocaleTimeString()}. You cannot submit forms, change account details, or upload payments here.</p><button className="btn btn-secondary" onClick={() => { setSession(null); setView(null); }}>End support access</button></div>
    <p>{view.email} · {view.portal === 'USER' ? 'General training' : 'Assessor & induction'}</p>
    {!view.records.length ? <p>No course records yet.</p> : <div className="table-responsive"><table className="data-table"><thead><tr><th>Training</th><th>Stage</th><th>Payment</th><th>Certificate</th></tr></thead><tbody>{view.records.map(record => <tr key={record.id}><td>{record.title}<small style={{ display: 'block' }}>{record.reference}</small></td><td>{record.status}</td><td>{record.payment}</td><td>{record.certificate}</td></tr>)}</tbody></table></div>}
  </section>;
  return <section className="card" style={{ marginTop: 16 }}><h3>Login assistance & support access</h3>
    <p>Codes are sent only to the participant. SMTP acceptance does not guarantee delivery to their inbox.</p>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {delivery && <>
      <label className="form-label" htmlFor="support-portal">Participant portal</label><select id="support-portal" className="form-input" value={portal} onChange={event => setPortal(event.target.value)}><option value="USER">General training</option>{delivery.assessorAvailable && <option value="ASSESSOR">Assessor & induction</option>}</select>
      <div className="form-step-actions" style={{ margin: '12px 0' }}><button className="btn btn-secondary" disabled={busy} onClick={() => action(async () => { const result = await api.post(`${base}/resend`, { portal }); setMessage(result.data.message); await load(); })}>Send new login code to participant</button><button className="btn btn-secondary" disabled={busy} onClick={() => action(load)}>Refresh delivery status</button></div>
      <p>Most recent request: {delivery.requests[0] ? new Date(delivery.requests[0].createdAt).toLocaleString() : 'None'}. Resends have a 60-second cooldown and an hourly limit.</p>
      <details><summary>Recent email sending history ({delivery.emails.length})</summary>{delivery.emails.length ? <ul>{delivery.emails.map(item => <li key={item.id}>{new Date(item.createdAt).toLocaleString()} — {label(item.status)}</li>)}</ul> : <p>No sending records. Email may be disabled or the recipient suppressed; check System Health.</p>}</details>
      <h4 style={{ marginTop: 20 }}>Open a read-only account view</h4><label className="form-label" htmlFor="support-reason">Reason for access</label><textarea id="support-reason" className="form-input" minLength={10} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
      <label className="form-label" htmlFor="support-code">Your authenticator code</label><input id="support-code" className="form-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
      <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || reason.trim().length < 10 || code.length !== 6} onClick={() => action(async () => { const result = await api.post(`${base}/start`, { portal, reason, code }); setCode(''); setSession(result.data.data); const snapshot = await api.get(`/v1/auth/support/sessions/${result.data.data.id}`); setView(snapshot.data.data); })}>Open read-only support access</button>
    </>}
  </section>;
}
