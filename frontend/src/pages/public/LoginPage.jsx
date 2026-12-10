import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { InlineLoader } from '../../components/ui/Loader';
import api from '../../api/axios';
import { GraduationCap, Lock, Mail, ShieldCheck, UserRound } from 'lucide-react';
import TurnstileWidget from '../../components/auth/TurnstileWidget';
import useAuthConfig from '../../hooks/useAuthConfig';
import PasswordInput from '../../components/auth/PasswordInput';
import ParticipantLogin from './ParticipantLogin';

const PORTALS = {
  USER: {
    title: 'Participant sign in',
    subtitle: 'Manage training applications, payments, and certificates.',
    destination: '/dashboard/user',
    icon: UserRound,
  },
  TRAINER: {
    title: 'Trainer sign in',
    subtitle: 'Manage general training, Assessor Training, and Induction assignments.',
    destination: '/dashboard/trainer',
    icon: GraduationCap,
  },
  ADMIN: {
    title: 'Administration sign in',
    subtitle: 'Secure access to programme and portal management.',
    destination: '/dashboard/admin',
    icon: ShieldCheck,
  },
};

export default function LoginPage({ portal = 'USER' }) {
  return portal === 'USER' ? <ParticipantLogin /> : <PasswordLogin portal={portal} />;
}

function PasswordLogin({ portal }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [verificationNeeded, setVerificationNeeded] = useState(false);
  const [totpStep, setTotpStep] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [loginError, setLoginError] = useState(() => {
    const notice = sessionStorage.getItem('iqas_auth_notice') || '';
    sessionStorage.removeItem('iqas_auth_notice');
    return notice;
  });
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const portalConfig = PORTALS[portal];
  const PortalIcon = portalConfig.icon;
  const { turnstileSiteKey } = useAuthConfig();
  const onTurnstileToken = useCallback(token => setTurnstileToken(token), []);

  const onChange = (e) => {
    setLoginError('');
    setVerificationNeeded(false);
    setForm(p => ({ ...p, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setLoginError('');
    try {
      const res = await api.post('/v1/auth/login', { ...form, portal, turnstileToken });
      const result = res.data.data;
      if (result.requiresTotpEnrollment) {
        const setup = await api.post('/v1/auth/totp/enroll', { enrollmentToken: result.enrollmentToken });
        setTotpStep({ type: 'enroll', token: result.enrollmentToken, ...setup.data.data });
        return;
      }
      if (result.requiresTotp) {
        setTotpStep({ type: 'verify', token: result.totpToken });
        return;
      }
      login(result.user);
      toast.success('Welcome back!');
      navigate(portalConfig.destination);
    } catch (err) {
      const isCredentialError = err.response?.status === 401;
      const message = isCredentialError
        ? 'Email or password is incorrect.'
        : err.response?.data?.message
          || 'Login failed. Please try again.';
      setLoginError(message);
      if (err.response?.status === 403 && /verify your email/i.test(message)) setVerificationNeeded(true);
      api.post('/v1/auth/login/challenge-status', { email: form.email, portal })
        .then(response => setTurnstileRequired(response.data.data.required))
        .catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    setLoading(true);
    try {
      await api.post('/v1/auth/email/resend', { kind: 'user', email: form.email, turnstileToken });
      toast.success('If this account still needs verification, a new email has been sent.');
      setVerificationNeeded(false);
      setTurnstileToken('');
    } catch (error) {
      setLoginError(error.response?.data?.message || 'Unable to resend the verification email.');
    } finally { setLoading(false); }
  };

  const handleTotp = async (event) => {
    event.preventDefault();
    setLoading(true);
    setLoginError('');
    try {
      const endpoint = totpStep.type === 'enroll' ? '/v1/auth/totp/enroll/verify' : '/v1/auth/totp/verify';
      const tokenField = totpStep.type === 'enroll' ? 'enrollmentToken' : 'totpToken';
      const response = await api.post(endpoint, { [tokenField]: totpStep.token, code: totpCode });
      login(response.data.data.user);
      if (response.data.data.recoveryCodes?.length) {
        setRecoveryCodes(response.data.data.recoveryCodes);
        return;
      }
      if (response.data.data.recoveryCodeUsed) toast.warning('A recovery code was used and is now invalid.');
      toast.success('Welcome back!');
      navigate(portalConfig.destination);
    } catch (error) {
      setLoginError(error.response?.data?.message || 'Unable to verify the code.');
    } finally { setLoading(false); }
  };

  if (recoveryCodes.length) return (
    <div className="auth-page"><div className="auth-card">
      <div className="auth-logo">IQAS</div>
      <h1>Save your recovery codes</h1>
      <p className="auth-subtitle">Each code works once if you lose access to your authenticator. Store them somewhere secure; they will not be shown again.</p>
      <pre style={{ textAlign: 'left', padding: 16, borderRadius: 8, background: 'var(--bg)', lineHeight: 1.8 }}>{recoveryCodes.join('\n')}</pre>
      <button className="btn btn-primary" onClick={() => navigate(portalConfig.destination)}>I have saved these codes</button>
    </div></div>
  );

  if (totpStep) return (
    <div className="auth-page"><div className="auth-card">
      <div className="auth-logo">IQAS</div>
      <h1>{totpStep.type === 'enroll' ? 'Set up two-step verification' : 'Authenticator verification'}</h1>
      {totpStep.type === 'enroll' ? <>
        <p className="auth-subtitle">Scan this once with Google Authenticator, Microsoft Authenticator, or another TOTP app.</p>
        <img src={totpStep.qrCodeDataUrl} alt="Authenticator setup QR code" style={{ width: 220, maxWidth: '100%', margin: '0 auto 12px' }} />
        <details><summary>Cannot scan?</summary><code style={{ overflowWrap: 'anywhere' }}>{totpStep.manualKey}</code></details>
      </> : <p className="auth-subtitle">Enter the current six-digit code, or one unused recovery code.</p>}
      <form className="auth-form" onSubmit={handleTotp}>
        <div className="form-group"><label className="form-label">Authenticator or recovery code</label>
          <input className="form-input" inputMode={totpStep.type === 'enroll' ? 'numeric' : 'text'} autoComplete="one-time-code" value={totpCode} onChange={event => { setTotpCode(event.target.value); setLoginError(''); }} autoFocus required />
        </div>
        {loginError && <div className="login-inline-error" role="alert">{loginError}</div>}
        <button className="btn btn-primary" disabled={loading}>{loading ? <InlineLoader /> : 'Verify & Sign In'}</button>
      </form>
    </div></div>
  );

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">IQAS</div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginBottom: 5 }}>
          <PortalIcon size={20} color="var(--indigo-light)" aria-hidden="true" />
          <h1 className="auth-heading">{portalConfig.title}</h1>
        </div>
        <p className="auth-subtitle">{portalConfig.subtitle}</p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">Email Address</label>
            <div style={{ position: 'relative' }}>
              <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                id="login-email"
                type="email" name="email" className="form-input"
                style={{ paddingLeft: 36 }}
                placeholder="you@example.com"
                value={form.email} onChange={onChange} required autoFocus
                aria-invalid={Boolean(loginError)}
                aria-describedby={loginError ? 'login-error' : undefined}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">Password</label>
            <PasswordInput
                id="login-password"
                name="password" className="form-input"
                leadingIcon={Lock}
                placeholder="••••••••"
                value={form.password} onChange={onChange} required
                autoComplete="current-password"
                aria-invalid={Boolean(loginError)}
                aria-describedby={loginError ? 'login-error' : undefined}
              />
          </div>

          {loginError && (
            <div id="login-error" className="login-inline-error" role="alert">
              {loginError}
            </div>
          )}

          {(turnstileRequired || verificationNeeded) && (
            <TurnstileWidget siteKey={turnstileSiteKey} onToken={onTurnstileToken} />
          )}

          {verificationNeeded && <button type="button" className="btn btn-secondary" disabled={loading || !turnstileToken} onClick={resendVerification}>Resend verification email</button>}

          <button id="login-submit" type="submit" className="btn btn-primary" style={{ marginTop: 8 }} disabled={loading || (turnstileRequired && !turnstileToken)}>
            {loading ? <InlineLoader /> : 'Sign in'}
          </button>
        </form>

        <div className="auth-footer">
          <Link to="/forgot-password">Forgot password?</Link> · <Link to="/">Back to IQAS</Link>
        </div>

        {portal === 'USER' && (
          <div className="auth-footer">
            Don't have an account? <Link to="/register">Create one</Link>
          </div>
        )}
      </div>
    </div>
  );
}
