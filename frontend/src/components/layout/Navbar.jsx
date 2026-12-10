import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';

const publicLinks = [
  { to: '/trainings', label: 'Training' },
  { to: '/assessor', label: 'Assessor Programmes' },
  { to: '/blogs', label: 'Insights' },
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const loginMenuRef = useRef(null);

  useEffect(() => {
    setLoginOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!loginOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!loginMenuRef.current?.contains(event.target)) setLoginOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') setLoginOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [loginOpen]);

  useEffect(() => {
    document.body.classList.toggle('nav-menu-open', mobileOpen);
    return () => document.body.classList.remove('nav-menu-open');
  }, [mobileOpen]);

  const dashPath = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role)
    ? '/dashboard/admin'
    : user?.role === 'TRAINER'
      ? '/dashboard/trainer'
      : '/dashboard/user';

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const navClass = ({ isActive }) => `nav-link ${isActive ? 'active' : ''}`;

  return (
    <header className="site-header">
      <nav className="navbar" aria-label="Primary navigation">
        <div className="container navbar-inner">
          <Link to="/" className="navbar-brand" aria-label="IQAS home" itemScope itemType="https://schema.org/Organization">
            <img className="navbar-brand-mark" src="/iqas-training-mark.svg" alt="" aria-hidden="true" itemProp="logo" />
            <span className="navbar-brand-copy"><strong itemProp="name">IQAS</strong><small>Professional Learning</small></span>
            <meta itemProp="url" content="/" />
          </Link>

          <div className="navbar-desktop">
            <div className="navbar-links">
              {publicLinks.map(link => <NavLink key={link.to} to={link.to} className={navClass}>{link.label}</NavLink>)}
            </div>
            {user ? (
              <div className="navbar-account-actions">
                <Link to={dashPath} className="btn btn-secondary btn-sm"><LayoutDashboard size={15} /> Dashboard</Link>
                <button className="btn btn-quiet btn-sm" onClick={handleLogout}><LogOut size={14} /> Sign out</button>
              </div>
            ) : (
              <div className="login-dropdown" ref={loginMenuRef}>
                <button
                  type="button"
                  className={`login-dropdown-trigger ${loginOpen ? 'is-open' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={loginOpen}
                  aria-controls="landing-login-menu"
                  onClick={() => setLoginOpen(open => !open)}
                >
                  Sign in <ChevronDown size={16} aria-hidden="true" />
                </button>
                {loginOpen && (
                  <div id="landing-login-menu" className="login-dropdown-menu" role="menu">
                    <Link to="/login/user" role="menuitem" className="login-dropdown-item">
                      <span className="login-dropdown-icon"><UserRound size={18} /></span>
                      <span><strong>Participant account</strong><small>General training applications and certificates</small></span>
                    </Link>
                    <Link to="/assessor/login" role="menuitem" className="login-dropdown-item">
                      <span className="login-dropdown-icon"><GraduationCap size={18} /></span>
                      <span><strong>Assessor account</strong><small>Assessor Training and Induction progress</small></span>
                    </Link>
                    <Link to="/login/trainer" role="menuitem" className="login-dropdown-item">
                      <span className="login-dropdown-icon"><GraduationCap size={18} /></span>
                      <span><strong>Trainer account</strong><small>Deliver general, assessor, and induction programmes</small></span>
                    </Link>
                    <Link to="/login/admin" role="menuitem" className="login-dropdown-item login-dropdown-admin">
                      <span className="login-dropdown-icon"><ShieldCheck size={18} /></span>
                      <span><strong>Administration</strong><small>Portal management</small></span>
                    </Link>
                    <Link to="/register" className="login-register-link">New participant? Create an account</Link>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="navbar-menu-button"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileOpen(open => !open)}
          >
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="mobile-navigation" id="mobile-navigation">
          <nav className="container" aria-label="Mobile navigation">
            {publicLinks.map(link => <NavLink key={link.to} to={link.to} className={navClass}>{link.label}</NavLink>)}
            <div className="mobile-navigation-divider" />
            {user ? <>
              <Link to={dashPath} className="nav-link"><LayoutDashboard size={17} /> Dashboard</Link>
              <button className="nav-link" onClick={handleLogout}><LogOut size={17} /> Sign out</button>
            </> : <>
              <span className="mobile-navigation-label">Sign in</span>
              <Link to="/login/user" className="nav-link"><UserRound size={17} /> General training participant</Link>
              <Link to="/assessor/login" className="nav-link"><GraduationCap size={17} /> Assessor programme participant</Link>
              <Link to="/login/trainer" className="nav-link"><GraduationCap size={17} /> Trainer account · all programmes</Link>
              <Link to="/register" className="btn btn-primary">Create participant account</Link>
            </>}
          </nav>
        </div>
      )}
    </header>
  );
}
