import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axios';
import TurnstileWidget from './TurnstileWidget';
import useAuthConfig from '../../hooks/useAuthConfig';

export default function EmailOtpForm({ purpose, onVerified, initialEmail = '' }) {
  const [email, setEmail] = useState(initialEmail);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [captcha, setCaptcha] = useState('');
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const { turnstileSiteKey } = useAuthConfig();
  const onToken = useCallback(value => setCaptcha(value), []);
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  const send = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/v1/auth/email-otp/request', { email, purpose, turnstileToken: captcha });
      setChallenge(data.data); setCode(''); setRemaining(data.data.resendAfterSeconds || 60); setMessage(data.message);
    } catch (err) { setError(err.response?.data?.message || 'Unable to request a code. Please try again.'); }
    finally { setBusy(false); setCaptcha(''); setCaptchaVersion(value => value + 1); }
  };
  const submit = async event => {
    event.preventDefault();
    if (!challenge) return send();
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/v1/auth/email-otp/verify', { email, purpose, challengeId: challenge.challengeId, code });
      onVerified(data.data);
    } catch (err) { setError(err.response?.data?.message || 'Unable to verify. Please try again.'); }
    finally { setBusy(false); }
  };
  return <form className="auth-form" onSubmit={submit}>
    <label className="form-label" htmlFor="otp-email">Email address</label>
    <input id="otp-email" className="form-input" type="email" autoComplete="email" maxLength={254} required value={email} readOnly={Boolean(challenge)} onChange={event => setEmail(event.target.value)} />
    {message && <p role="status">{message}</p>}
    {challenge && <><label className="form-label" htmlFor="email-code">Six-digit email code</label><input id="email-code" className="form-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} /><p className="field-hint">Valid for 5 minutes. Use the newest code. Never share it with anyone, including support.</p></>}
    {(!challenge || remaining === 0) && <TurnstileWidget key={captchaVersion} siteKey={turnstileSiteKey} onToken={onToken} />}
    {error && <p className="login-inline-error" role="alert">{error}</p>}
    <button className="btn btn-primary" disabled={busy || (!challenge && !captcha)}>{busy ? 'Please wait…' : challenge ? 'Verify email' : 'Send code'}</button>
    {challenge && <div className="form-step-actions"><button type="button" className="btn btn-secondary" disabled={busy || remaining > 0 || !captcha} onClick={send}>{remaining ? `Resend in ${remaining}s` : 'Resend code'}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setChallenge(null); setCode(''); setMessage(''); setError(''); }}>Change email</button></div>}
  </form>;
}
