import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import Loader from '../../components/ui/Loader';

export default function EmailVerificationPage() {
  const { kind, token } = useParams();
  const [state, setState] = useState({ loading: true, error: '' });

  useEffect(() => {
    let active = true;
    api.get(`/v1/auth/email/verify/${encodeURIComponent(kind)}/${encodeURIComponent(token)}`)
      .then(() => { if (active) setState({ loading: false, error: '' }); })
      .catch(error => { if (active) setState({ loading: false, error: error.response?.data?.message || 'Verification failed.' }); });
    return () => { active = false; };
  }, [kind, token]);

  if (state.loading) return <Loader fullPage />;
  const loginPath = kind === 'assessor' ? '/assessor/login' : '/login/user';
  return <main className="auth-page"><section className="auth-card" aria-live="polite">
    <div className="auth-logo">IQAS</div>
    <h1>{state.error ? 'Verification link unavailable' : 'Email verified'}</h1>
    <p className="auth-subtitle">{state.error || 'Your account is active. You can now sign in.'}</p>
    <Link className="btn btn-primary" to={loginPath}>Continue to sign in</Link>
  </section></main>;
}
