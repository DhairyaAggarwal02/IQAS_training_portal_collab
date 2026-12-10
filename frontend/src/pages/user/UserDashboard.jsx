import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, CreditCard, Award, BookOpen, ArrowRight, TrendingUp, Video, CalendarPlus } from 'lucide-react';
import Loader from '../../components/ui/Loader';
import LoadError from '../../components/ui/LoadError';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { formatDate, formatTime } from '../../utils/formatters';
import { downloadCalendarEvent } from '../../utils/calendar';

export default function UserDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setLoading(true); setError('');
    api.get('/dashboard/user').then(res => setData(res.data.data)).catch(() => setError('Unable to load your dashboard.')).finally(() => setLoading(false));
  }, [retry]);

  if (loading) return <Loader />;
  if (error) return <LoadError message={error} onRetry={() => setRetry(value => value + 1)}/>;

  const stats = data ? [
    { label: 'My Trainings', value: data.applications?.total ?? 0, icon: <FileText size={22} />, color: 'indigo', link: '/dashboard/user/applications' },
    { label: 'Registered',   value: data.applications?.approved ?? 0, icon: <TrendingUp size={22} />, color: 'emerald', link: '/dashboard/user/applications' },
    { label: 'Total Payments',     value: data.payments?.total ?? 0, icon: <CreditCard size={22} />, color: 'amber', link: '/dashboard/user/payments' },
    { label: 'Certificates',       value: data.certificates?.issued ?? 0, icon: <Award size={22} />, color: 'cyan', link: '/dashboard/user/certificates' },
  ] : [];

  const trainings = data ? [
    { label: 'Upcoming', value: data.trainings?.upcoming ?? 0, color: 'var(--cyan-light)' },
    { label: 'Ongoing',  value: data.trainings?.ongoing ?? 0,  color: 'var(--emerald)' },
    { label: 'Completed',value: data.trainings?.completed ?? 0, color: 'var(--text-secondary)' },
  ] : [];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Welcome back, {user?.firstName}! 👋</h1>
        <p className="page-subtitle">Here's an overview of your training journey</p>
      </div>

      <div className="stats-grid">
        {stats.map(s => (
          <Link key={s.label} to={s.link} style={{ textDecoration: 'none' }}>
            <div className="stat-card">
              <div className={`stat-icon ${s.color}`}>{s.icon}</div>
              <div>
                <div className="stat-value">{s.value}</div>
                <div className="stat-label">{s.label}</div>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <div className="user-dashboard-summary-grid">
        {/* Training Status */}
        <div className="card">
          <div className="section-header">
            <span className="section-title">Training Status</span>
            <Link to="/dashboard/user/applications" style={{ fontSize: '0.8125rem', color: 'var(--indigo-light)', display: 'flex', alignItems: 'center', gap: 4 }}>View all <ArrowRight size={13} /></Link>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            {trainings.map(t => (
              <div key={t.label} style={{ flex: 1, textAlign: 'center', padding: '16px 8px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, color: t.color }}>{t.value}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>{t.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Payment Summary */}
        <div className="card">
          <div className="section-header">
            <span className="section-title">Payment Summary</span>
            <Link to="/dashboard/user/payments" style={{ fontSize: '0.8125rem', color: 'var(--indigo-light)', display: 'flex', alignItems: 'center', gap: 4 }}>View all <ArrowRight size={13} /></Link>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            {[
              { label: 'Pending', value: data?.payments?.pending ?? 0, color: 'var(--amber)' },
              { label: 'Success', value: data?.payments?.success ?? 0, color: 'var(--emerald)' },
              { label: 'Failed',  value: data?.payments?.failed ?? 0,  color: 'var(--rose)' },
            ].map(p => (
              <div key={p.label} style={{ flex: 1, textAlign: 'center', padding: '16px 8px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, color: p.color }}>{p.value}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>{p.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {data?.meetings?.length > 0 && (
        <section className="card" style={{ marginTop: 20 }}>
          <div className="section-header">
            <span className="section-title">My Meetings</span>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Available after registration approval</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            {data.meetings.map(meeting => (
              <div key={meeting.applicationId} style={{ padding: 16, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.03)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Video size={17} color="var(--emerald)" />
                  <strong>{meeting.title}</strong>
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem', marginBottom: 12 }}>
                  {formatDate(meeting.startTime, meeting.timezone)}–{formatDate(meeting.endTime, meeting.timezone)} · {formatTime(meeting.startTime, meeting.timezone)}–{formatTime(meeting.endTime, meeting.timezone)} ({meeting.timezone})
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><a className="btn btn-primary btn-sm" href={meeting.meetingLink} target="_blank" rel="noopener noreferrer">
                  <Video size={14} /> Join Meeting
                </a><button className="btn btn-secondary btn-sm" onClick={() => downloadCalendarEvent({ title: meeting.title, startTime: meeting.startTime, endTime: meeting.endTime, location: meeting.meetingLink, url: meeting.meetingLink })}><CalendarPlus size={14} /> Calendar</button></div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Links */}
      <div className="card" style={{ marginTop: 20 }}>
        <div className="section-title" style={{ marginBottom: 16 }}>Quick Actions</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/trainings" className="btn btn-secondary"><BookOpen size={15} /> Browse Trainings</Link>
          <Link to="/dashboard/user/applications" className="btn btn-secondary"><FileText size={15} /> My Trainings</Link>
          <Link to="/dashboard/user/payments" className="btn btn-secondary"><CreditCard size={15} /> My Payments</Link>
          <Link to="/dashboard/user/certificates" className="btn btn-secondary"><Award size={15} /> My Certificates</Link>
        </div>
      </div>
    </div>
  );
}
