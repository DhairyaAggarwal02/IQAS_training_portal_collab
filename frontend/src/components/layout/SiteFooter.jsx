import { Link } from 'react-router-dom';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer-grid">
        <div className="site-footer-brand">
          <Link to="/" className="site-footer-logo" aria-label="IQAS home">IQAS</Link>
          <p>Professional learning, assessor development, and verifiable achievement—managed with care.</p>
        </div>
        <div className="site-footer-links">
          <div>
            <strong>Learning</strong>
            <Link to="/trainings">Training programmes</Link>
            <Link to="/blogs">Insights</Link>
          </div>
          <div>
            <strong>Assessor programmes</strong>
            <Link to="/assessor">Programme overview</Link>
            <Link to="/assessor/register">Start an application</Link>
          </div>
          <div>
            <strong>Account</strong>
            <Link to="/login/user">Participant sign in</Link>
            <Link to="/assessor/login">Assessor sign in</Link>
            <Link to="/login/trainer">Trainer sign in</Link>
          </div>
        </div>
      </div>
      <div className="container site-footer-bottom">
        <span>© {new Date().getFullYear()} IQAS. All rights reserved.</span>
        <span>Training Management System</span>
      </div>
    </footer>
  );
}
