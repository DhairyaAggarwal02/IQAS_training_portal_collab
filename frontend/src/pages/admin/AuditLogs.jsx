import { useEffect, useRef, useState } from 'react';
import { Eye, RefreshCw } from 'lucide-react';
import api from '../../api/axios';
import Loader from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { formatDateTime } from '../../utils/formatters';

const ACTION_LABELS = {
  ROLE_CHANGED: 'Role Changed',
  TRAINER_ACTIVATED: 'Trainer Activated',
  TRAINER_DEACTIVATED: 'Trainer Deactivated',
  PAYMENT_APPROVED: 'Payment Approved',
  PAYMENT_REJECTED: 'Payment Rejected',
  PAYMENT_WAIVED: 'Payment Waived',
  TRAINING_CANCELLED: 'Training Cancelled',
  TRAINING_UNCANCELLED: 'Training Uncancelled',
  TRAINING_UPDATED: 'Training Updated',
  COMPLIMENTARY_REGISTRATION: 'Complimentary Registration',
  CERTIFICATE_ISSUED: 'Certificate Issued',
  CERTIFICATE_REISSUED: 'Certificate Reissued',
  CERTIFICATE_WITHHELD: 'Certificate Withheld',
  CERTIFICATE_RELEASED: 'Certificate Released',
  TRAINER_INVITED: 'Trainer Invited',
  TRAINER_INVITATION_ACCEPTED: 'Trainer Invitation Accepted',
  TRAINER_INVITATION_REJECTED: 'Trainer Invitation Rejected',
  TRAINER_REMOVED: 'Trainer Removed',
  TRAINER_PAYOUT_RECORDED: 'Trainer Payout Recorded',
  TRAINER_ACCOUNT_INVITED: 'Trainer Account Invited',
  TRAINER_VERIFICATION_SUBMITTED: 'Trainer Verification Submitted',
  TRAINER_VERIFICATION_APPROVED: 'Trainer Verification Approved',
  TRAINER_VERIFICATION_CHANGES_REQUESTED: 'Trainer Verification Changes Requested',
  TRAINER_VERIFICATION_REJECTED: 'Trainer Verification Rejected',
  TRAINER_PROFILE_CHANGE_SUBMITTED: 'Trainer Profile Change Submitted',
  TRAINER_PROFILE_CHANGE_APPROVED: 'Trainer Profile Change Approved',
  TRAINER_PROFILE_CHANGE_CHANGES_REQUESTED: 'Trainer Profile Changes Requested',
  TRAINER_PROFILE_CHANGE_REJECTED: 'Trainer Profile Change Rejected',
  TRAINER_PROFILE_CHANGE_WITHDRAWN: 'Trainer Profile Change Withdrawn',
  CERTIFICATE_DISPLAY_NAME_CHANGED: 'Certificate Display Name Changed',
  SUPER_ADMIN_CREATED: 'Super Admin Created',
  ADMIN_LATE_ENROLLMENT: 'Admin Late Enrollment',
  RETROACTIVE_ENROLLMENT: 'Retroactive Enrollment',
  ATTENDANCE_CONFIRMED: 'Attendance Confirmed',
  PAYMENT_SETTINGS_UPDATED: 'Payment Settings Updated',
  ADMIN_TOTP_RESET: 'Administrator Authenticator Reset',
};

const JsonDetails = ({ value }) => {
  if (!value) return <span style={{ color: 'var(--text-muted)' }}>—</span>;
  return (
    <pre style={{
      margin: 0,
      padding: 12,
      borderRadius: 8,
      background: 'rgba(0,0,0,0.25)',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      fontSize: '0.75rem',
      color: 'var(--text-secondary)',
    }}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
};

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [actions, setActions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ search: '', action: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const toast = useToast();
  const initialLoad = useRef(null);

  const load = async (page = 1) => {
    setLoading(true);
    try {
      const params = { page, limit: 25 };
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.action) params.action = filters.action;
      if (filters.from) params.from = new Date(`${filters.from}T00:00:00`).toISOString();
      if (filters.to) params.to = new Date(`${filters.to}T23:59:59.999`).toISOString();
      const response = await api.get('/v1/audit-logs', { params });
      setLogs(response.data.data.logs);
      setActions(response.data.data.actions);
      setPagination(response.data.data.pagination);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  };

  initialLoad.current = load;
  useEffect(() => { initialLoad.current(); }, []);

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="page-title">Audit Logs</h1>
          <p className="page-subtitle">Append-only history of sensitive administrative actions. Super Admin access only.</p>
        </div>
        <button className="btn btn-secondary" onClick={() => load(pagination.page)}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr 1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="audit-search">Search</label>
            <input id="audit-search" className="form-input" type="search"
              placeholder="Actor, email, entity, or reason"
              value={filters.search}
              onChange={event => setFilters(previous => ({ ...previous, search: event.target.value }))}
              onKeyDown={event => { if (event.key === 'Enter') load(1); }} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="audit-action">Action</label>
            <select id="audit-action" className="form-input" value={filters.action}
              onChange={event => setFilters(previous => ({ ...previous, action: event.target.value }))}>
              <option value="">All actions</option>
              {actions.map(action => <option key={action} value={action}>{ACTION_LABELS[action] || action}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="audit-from">From</label>
            <input id="audit-from" className="form-input" type="date" value={filters.from}
              onChange={event => setFilters(previous => ({ ...previous, from: event.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="audit-to">To</label>
            <input id="audit-to" className="form-input" type="date" value={filters.to}
              onChange={event => setFilters(previous => ({ ...previous, to: event.target.value }))} />
          </div>
          <button className="btn btn-primary" onClick={() => load(1)}>Apply Filters</button>
        </div>
      </div>

      {loading ? <Loader /> : logs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📋</div>
          <div className="empty-title">No audit records found</div>
          <div className="empty-desc">Sensitive administrative actions will appear here.</div>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Time</th><th>Action</th><th>Performed By</th><th>Target</th><th>Reason</th><th>Details</th></tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id}>
                    <td style={{ fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>{formatDateTime(log.createdAt)}</td>
                    <td><span className="badge badge-violet">{ACTION_LABELS[log.action] || log.action}</span></td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{log.actor.firstName} {log.actor.lastName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{log.actor.email}</div>
                      <Badge value={log.actorRole} type="role" />
                    </td>
                    <td style={{ fontSize: '0.8125rem' }}>{log.entityType} #{log.entityId}</td>
                    <td style={{ maxWidth: 220, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>{log.reason || '—'}</td>
                    <td><button className="btn-icon" aria-label="View audit details" onClick={() => setDetail(log)}><Eye size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{pagination.total} total records</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button className="btn btn-secondary btn-sm" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>Previous</button>
              <span style={{ fontSize: '0.8125rem' }}>Page {pagination.page} of {Math.max(1, pagination.pages)}</span>
              <button className="btn btn-secondary btn-sm" disabled={pagination.page >= pagination.pages} onClick={() => load(pagination.page + 1)}>Next</button>
            </div>
          </div>
        </>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Audit Record Details" size="lg">
        {detail && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><span className="form-label">Action</span><div>{ACTION_LABELS[detail.action] || detail.action}</div></div>
              <div><span className="form-label">Timestamp</span><div>{formatDateTime(detail.createdAt)}</div></div>
              <div><span className="form-label">Entity</span><div>{detail.entityType} #{detail.entityId}</div></div>
              <div><span className="form-label">Target User ID</span><div>{detail.targetUserId || '—'}</div></div>
              <div><span className="form-label">IP Address</span><div>{detail.ipAddress || '—'}</div></div>
              <div><span className="form-label">Reason</span><div>{detail.reason || '—'}</div></div>
            </div>
            <div>
              <span className="form-label">Previous Values</span>
              <JsonDetails value={detail.oldValues} />
            </div>
            <div>
              <span className="form-label">New Values</span>
              <JsonDetails value={detail.newValues} />
            </div>
            <div>
              <span className="form-label">User Agent</span>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{detail.userAgent || '—'}</div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
