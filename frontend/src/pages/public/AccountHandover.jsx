import { useState } from 'react';
import { Link } from 'react-router-dom';
import EmailOtpForm from '../../components/auth/EmailOtpForm';
import api from '../../api/axios';

export default function AccountHandover() {
  const [proof, setProof] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accept = async () => {
    setBusy(true); setError('');
    try { await api.post('/v1/managed-accounts/handover', proof); setDone(true); }
    catch (err) { setError(err.response?.data?.message || 'Handover could not be completed.'); }
    finally { setBusy(false); }
  };
  return <main className="auth-page"><section className="auth-card"><h1>Take over your account</h1><p>Your administrator must authorise this first. Your registrations and certificates will stay with your account.</p>
    {error && <p role="alert">{error}</p>}
    {done ? <><p>Your account is now self-managed. Staff management access has ended.</p><Link to="/login/user">General training sign in</Link><p><Link to="/assessor/login">Assessor / induction sign in</Link></p></> : proof ? <><p>Email verified: {proof.email}. You will now manage your own registrations and payments.</p><button className="btn btn-primary" disabled={busy} onClick={accept}>{busy ? 'Please wait…' : 'Accept handover'}</button></> : <EmailOtpForm purpose="MANAGED_HANDOVER" onVerified={setProof} />}
  </section></main>;
}
