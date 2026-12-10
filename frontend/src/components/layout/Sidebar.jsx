import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getInitials } from '../../utils/formatters';
import {
  LayoutDashboard, BookOpen, CreditCard,
  Award, Users, LogOut, GraduationCap, UserCircle,
  MessageSquare, RefreshCw, Newspaper, Activity, ScrollText, UserCheck, WalletCards
} from 'lucide-react';

const adminLinks = [
  { section: 'Overview' },
  { to: '/dashboard/admin',              icon: <LayoutDashboard size={18} />, label: 'Dashboard' },
  { section: 'Programmes' },
  { to: '/dashboard/admin/trainings',    icon: <BookOpen size={18} />,        label: 'General Trainings' },
  { to: '/dashboard/admin/assessor-programme', icon: <GraduationCap size={18} />, label: 'Assessor & Induction' },
  { section: 'Trainers' },
  { to: '/dashboard/admin/trainer-verifications', icon: <UserCheck size={18} />, label: 'Invitations & Verification' },
  { to: '/dashboard/admin/trainer-payments', icon: <WalletCards size={18} />, label: 'Trainer Payments' },
  { section: 'People & Communication' },
  { to: '/dashboard/admin/people',       icon: <Users size={18} />,           label: 'People & Accounts' },
  { to: '/dashboard/admin/feedback',     icon: <MessageSquare size={18} />,   label: 'Feedback' },
  { to: '/dashboard/admin/blogs',        icon: <Newspaper size={18} />,       label: 'Blogs' },
  { section: 'System' },
  { to: '/dashboard/admin/profile',      icon: <UserCircle size={18} />,      label: 'My Profile' },
  { to: '/dashboard/admin/operations',   icon: <Activity size={18} />,        label: 'System Health' },
  { to: '/dashboard/admin/audit-logs',   icon: <ScrollText size={18} />,      label: 'Audit Log', superAdminOnly: true },
];

const userLinks = [
  { section: 'Overview' },
  { to: '/dashboard/user',              icon: <LayoutDashboard size={18} />, label: 'Overview' },
  { section: 'Training' },
  { to: '/trainings',                   icon: <BookOpen size={18} />,        label: 'Browse Trainings' },
  { to: '/dashboard/user/applications', icon: <GraduationCap size={18} />,   label: 'My Trainings' },
  { to: '/dashboard/user/payments',     icon: <CreditCard size={18} />,      label: 'My Payments' },
  { to: '/dashboard/user/certificates', icon: <Award size={18} />,           label: 'My Certificates' },
  { section: 'Account' },
  { to: '/dashboard/user/profile',      icon: <UserCircle size={18} />,      label: 'Profile' },
];

const trainerLinks = [
  { section: 'Training' },
  { to: '/dashboard/trainer', icon: <BookOpen size={18} />, label: 'My Assignments' },
  { to: '/dashboard/trainer/payments', icon: <CreditCard size={18} />, label: 'My Payments' },
  { section: 'Account' },
  { to: '/dashboard/trainer/profile', icon: <UserCircle size={18} />, label: 'Profile' },
];

export default function Sidebar({ open = false, onNavigate }) {
  const { user, logout, roles } = useAuth();
  const navigate = useNavigate();

  const isAdministrative = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role);
  const links = isAdministrative
    ? adminLinks.filter(link => !link.superAdminOnly || user?.role === 'SUPER_ADMIN')
    : user?.role === 'TRAINER'
      ? trainerLinks
      : userLinks;

  const handleLogout = () => { logout(); navigate('/'); };
  const changeWorkspace = async event => {
    const role = event.target.value;
    if (!role || role === user.role) return;
    await logout();
    navigate(['ADMIN', 'SUPER_ADMIN'].includes(role) ? '/login/admin' : role === 'TRAINER' ? '/login/trainer' : '/login/user');
    onNavigate?.();
  };

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Dashboard navigation">
      <div className="sidebar-logo">
        <GraduationCap size={22} color="var(--indigo-light)" style={{ marginRight: 8 }} />
        <span className="sidebar-logo-text">IQAS</span>
      </div>

      <nav className="sidebar-nav">
        <div className="sidebar-section">
          <div className="sidebar-section-label">
            {user?.role === 'SUPER_ADMIN' ? 'Super Admin' : user?.role === 'ADMIN' ? 'Admin Panel' : user?.role === 'TRAINER' ? 'Trainer Panel' : 'My Account'}
          </div>
          {links.map((link, index) => link.section ? (
            <div className="sidebar-group-label" key={`${link.section}-${index}`}>{link.section}</div>
          ) : (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to.endsWith('/admin') || link.to.endsWith('/user') || link.to.endsWith('/trainer')}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              onClick={onNavigate}
            >
              <span className="icon">{link.icon}</span>
              {link.label}
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="sidebar-footer">
        {roles.length > 1 && <label className="workspace-switcher">
          <span><RefreshCw size={13} /> Workspace</span>
          <select value={user.role} onChange={changeWorkspace} aria-label="Change workspace">
            {roles.map(role => <option key={role} value={role}>{role.replace('_', ' ')}</option>)}
          </select>
        </label>}
        <div className="sidebar-user">
          <div className="sidebar-avatar">
            {getInitials(user?.firstName, user?.lastName)}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="sidebar-user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.firstName} {user?.lastName}
            </div>
            <div className="sidebar-user-role">{user?.role}</div>
          </div>
          <button className="btn-icon" title="Logout" aria-label="Log out" onClick={handleLogout}>
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
