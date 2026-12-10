import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import TurnstileWidget from '../../components/auth/TurnstileWidget';
import useAuthConfig from '../../hooks/useAuthConfig';
import { InlineLoader } from '../../components/ui/Loader';
import PasswordInput from '../../components/auth/PasswordInput';

export default function PasswordRecoveryPage({ reset = false }) {
  const { token } = useParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileRequired, setTurnstileRequired] = useState(!reset);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const { turnstileSiteKey } = useAuthConfig();
  const onToken = useCallback(value => setTurnstileToken(value), []);

  const submit = async event => {
    event.preventDefault();
    setLoading(true); setError('');
    try {
      if (reset) {
        await api.post('/v1/auth/password/reset', { token, password, turnstileToken });
        setMessage('Password reset. You can now sign in.');
      } else {
        await api.post('/v1/auth/password/forgot', { email, turnstileToken });
        setMessage('If that account exists, a recovery email has been sent.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to complete the request.');
      if (reset) {
        api.post('/v1/auth/password/reset/challenge-status', { token })
          .then(response => setTurnstileRequired(response.data.data.required))
          .catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  return <div className="auth-page"><div className="auth-card">
    <div className="auth-logo">IQAS</div>
    <h1>{reset ? 'Set a new password' : 'Recover your password'}</h1>
    <p className="auth-subtitle">{reset ? 'Choose a secure password.' : 'We will email a secure, one-hour reset link.'}</p>
    <form className="auth-form" onSubmit={submit}>
      {reset
        ? <div className="form-group"><label className="form-label" htmlFor="recovery-password">New password</label><PasswordInput id="recovery-password" className="form-input" minLength="12" autoComplete="new-password" placeholder="At least 12 characters" value={password} onChange={e => setPassword(e.target.value)} required /></div>
        : <div className="form-group"><label className="form-label" htmlFor="recovery-email">Email address</label><input id="recovery-email" className="form-input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>}
      {turnstileRequired && <TurnstileWidget siteKey={turnstileSiteKey} onToken={onToken} />}
      {error && <div className="login-inline-error">{error}</div>}
      {message && <div style={{ color: 'var(--emerald)', fontSize: '.875rem' }}>{message}</div>}
      <button className="btn btn-primary" disabled={loading || (turnstileRequired && !turnstileToken)}>{loading ? <InlineLoader /> : reset ? 'Reset password' : 'Send recovery email'}</button>
    </form>
    <div className="auth-footer"><Link to="/login/user">Back to sign in</Link></div>
  </div></div>;
}
