import { Link, useNavigate } from 'react-router-dom';
import EmailOtpForm from '../../components/auth/EmailOtpForm';
import { useAuth } from '../../context/AuthContext';

export default function ParticipantLogin({ assessor = false }) {
  const navigate = useNavigate();
  const { login } = useAuth();
  return <div className="auth-page"><div className="auth-card"><div className="auth-logo">IQAS</div>
    <h1 className="auth-heading">{assessor ? 'Assessor & induction sign in' : 'Participant sign in'}</h1>
    <p className="auth-subtitle">Enter your registered email. We’ll send a one-time code—no password needed.</p>
    <EmailOtpForm purpose={assessor ? 'ASSESSOR' : 'USER'} onVerified={data => {
      if (assessor) localStorage.setItem('iqas_assessor', JSON.stringify(data.account)); else login(data.user);
      navigate(assessor ? '/assessor/dashboard' : '/dashboard/user');
    }} />
    <div className="auth-footer">New here? <Link to={assessor ? '/assessor/register' : '/register'}>Create an account</Link>{assessor && <> · <Link to="/assessor/induction">Induction registration</Link></>}<br /><Link to={assessor ? '/assessor' : '/'}>Back to portal</Link></div>
  </div></div>;
}
