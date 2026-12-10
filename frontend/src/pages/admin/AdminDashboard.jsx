import { useEffect, useState } from 'react';
import { Users, BookOpen, CreditCard, Award, TrendingUp, DollarSign, Clock, ArrowRight, AlertCircle } from 'lucide-react';
import Loader from '../../components/ui/Loader';
import api from '../../api/axios';
import { formatCurrency } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    api.get('/dashboard/admin').then(res => setData(res.data.data)).finally(() => setLoading(false));
  }, []);

  if (loading) return <Loader />;

  const userStats = [
    { label: 'Users', value: data?.users?.users ?? 0, icon: <Users size={22} />, color: 'emerald', to: '/dashboard/admin/people?area=accounts&section=users' },
    { label: 'Trainers', value: data?.users?.trainers ?? 0, icon: <BookOpen size={22} />, color: 'violet', to: '/dashboard/admin/people?area=accounts&section=trainers' },
    { label: 'Admins', value: (data?.users?.admins ?? 0) + (data?.users?.superAdmins ?? 0), icon: <Users size={22} />, color: 'cyan', to: '/dashboard/admin/people?area=accounts&section=admins' },
  ];
  const trainingStats = [
    { label: 'Total Trainings', value: data?.trainings?.total ?? 0, icon: <BookOpen size={22} />, color: 'indigo', to: '/dashboard/admin/trainings?status=ALL' },
    { label: 'Upcoming', value: data?.trainings?.upcoming ?? 0, icon: <Clock size={22} />, color: 'cyan', to: '/dashboard/admin/trainings?status=UPCOMING' },
    { label: 'Ongoing', value: data?.trainings?.ongoing ?? 0, icon: <TrendingUp size={22}/>, color: 'emerald', to: '/dashboard/admin/trainings?status=ONGOING' },
    { label: 'Completed', value: data?.trainings?.completed ?? 0, icon: <BookOpen size={22} />, color: 'amber', to: '/dashboard/admin/trainings?status=COMPLETED' },
  ];
  const financeStats = [
    ...(isSuperAdmin ? [{
      label: 'Total Revenue',
      value: formatCurrency(data?.payments?.revenue ?? 0),
      icon: <DollarSign size={22} />,
      color: 'emerald',
      raw: true,
      valueClassName: 'stat-value-revenue',
      cardClassName: 'stat-card-revenue',
      to: '/dashboard/admin/payments?area=participant-payments&status=SUCCESS',
    }] : []),
    { label: 'Total Payments', value: data?.payments?.total ?? 0, icon: <CreditCard size={22} />, color: 'indigo', to: '/dashboard/admin/payments?area=participant-payments&status=ALL' },
    { label: 'Pending', value: data?.payments?.pending ?? 0, icon: <Clock size={22} />, color: 'amber', to: '/dashboard/admin/payments?area=participant-payments&status=PENDING' },
    { label: 'Certificates', value: data?.certificates?.issued ?? 0, icon: <Award size={22} />, color: 'cyan', to: '/dashboard/admin/certificates' },
  ];

  const StatGroup = ({ title, stats }) => (
    <div style={{ marginBottom: 28 }}>
      <h3 style={{ fontSize: '1rem', marginBottom: 14, color: 'var(--text-secondary)', fontWeight: 600 }}>{title}</h3>
      <div className="stats-grid">
        {stats.map(s => (
          <Link key={s.label} to={s.to} className={`stat-card ${s.cardClassName || ''}`} aria-label={`View ${s.label}`}>
            <div className={`stat-icon ${s.color}`}>{s.icon}</div>
            <div className="stat-content">
              <div className={`stat-value ${s.valueClassName || ''}`}>{s.raw ? s.value : s.value.toLocaleString()}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Admin Dashboard</h1>
        <p className="page-subtitle">Review what needs attention and open the area you need.</p>
      </div>

      <section className="action-queue">
        <div className="action-queue-heading"><div><span className="eyebrow">Needs attention</span><h2>Action queue</h2></div><AlertCircle size={22} /></div>
        <div className="action-queue-grid">{[
          ['Applications', data?.actionQueue?.pendingApplications, '/dashboard/admin/applications?status=PENDING'],
          ['Payments', data?.actionQueue?.pendingPayments, '/dashboard/admin/payments?area=participant-payments&status=PENDING'],
          ['Trainer reviews', data?.actionQueue?.pendingTrainerVerifications, '/dashboard/admin/trainer-verifications'],
          ['Assessor reviews', data?.actionQueue?.pendingAssessorApplications, '/dashboard/admin/assessor-programme'],
          ['System errors', data?.actionQueue?.unresolvedErrors, '/dashboard/admin/operations'],
        ].map(([label, value, to]) => <Link key={label} to={to} className={value ? 'has-work' : ''}><span><strong>{value || 0}</strong>{label}</span><ArrowRight size={16} /></Link>)}</div>
      </section>

      <StatGroup title="👥 Users" stats={userStats} />
      <StatGroup title="📚 Trainings" stats={trainingStats} />
      <StatGroup title="💰 Finance & Certificates" stats={financeStats} />

      {/* Applications Summary */}
      <div className="card">
        <h3 style={{ fontSize: '1rem', marginBottom: 16, fontWeight: 600 }}>📋 Applications Summary</h3>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {[
            { label: 'Total', value: data?.applications?.total ?? 0, color: 'var(--text-primary)', to: '/dashboard/admin/applications?status=ALL' },
            { label: 'Pending', value: data?.applications?.pending ?? 0, color: 'var(--amber)', to: '/dashboard/admin/applications?status=PENDING' },
            { label: 'Approved', value: data?.applications?.approved ?? 0, color: 'var(--emerald)', to: '/dashboard/admin/applications?status=APPROVED' },
            { label: 'Rejected', value: data?.applications?.rejected ?? 0, color: 'var(--rose)', to: '/dashboard/admin/applications?status=REJECTED' },
          ].map(item => (
            <Link key={item.label} to={item.to} className="dashboard-summary-link" style={{ flex: 1, minWidth: 100, padding: '16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)', textAlign: 'center', textDecoration: 'none' }}>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: item.color }}>{item.value}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>{item.label}</div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
