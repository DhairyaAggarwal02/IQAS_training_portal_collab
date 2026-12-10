import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, ExternalLink, Upload } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';

export default function ManageTrainerPayouts() {
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState('due');
  const [payTarget, setPayTarget] = useState(null);
  const [proof, setProof] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('ALL');
  const toast = useToast();

  const sections = useMemo(() => ({
    due: payouts.filter(payout => payout.status === 'DUE' && payout.paymentEligible),
    upcoming: payouts.filter(payout => payout.status === 'DUE' && !payout.paymentEligible),
    paid: payouts.filter(payout => payout.status === 'PAID'),
  }), [payouts]);

  const load = useCallback(() => {
    setLoading(true);
    api.get('/trainer-payouts')
      .then(response => setPayouts(response.data.data))
      .catch(error => toast.error(error.response?.data?.message || 'Unable to load trainer payouts.'))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const openProof = async (payout) => {
    try {
      const response = await api.get(`/trainer-payouts/${payout.id}/proof`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to open payment proof.');
    }
  };

  const recordPayment = async () => {
    if (!proof) {
      toast.error('Upload payment proof.');
      return;
    }
    setSaving(true);
    try {
      const body = new FormData();
      body.append('proof', proof);
      body.append('remarks', remarks.trim());
      await api.patch(`/trainer-payouts/${payTarget.id}/pay`, body);
      toast.success('Trainer payment recorded and proof shared.');
      setPayTarget(null);
      setProof(null);
      setRemarks('');
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to record trainer payment.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loader />;
  const rows = sections[activeSection].filter(payout => {
    const query = search.trim().toLowerCase();
    return (!query || [
      payout.programme?.title,
      payout.trainer?.firstName,
      payout.trainer?.lastName,
      payout.trainer?.email,
    ].filter(Boolean).join(' ').toLowerCase().includes(query))
      && (programmeFilter === 'ALL' || payout.programmeType === programmeFilter);
  });

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Trainer Payouts</h1>
        <p className="page-subtitle">Track compensation for general, assessor-training, and induction assignments</p>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search trainer, email, or training"
        onClear={() => { setSearch(''); setProgrammeFilter('ALL'); }}
        resultCount={rows.length}
        totalCount={sections[activeSection].length}
      >
        <select className="form-input data-toolbar-select" value={programmeFilter} onChange={event => setProgrammeFilter(event.target.value)} aria-label="Filter by programme">
          <option value="ALL">All programmes</option>
          <option value="GENERAL">General trainings</option>
          <option value="ASSESSOR_TRAINING">Assessor trainings</option>
          <option value="INDUCTION">Induction courses</option>
        </select>
      </DataToolbar>

      <div className="application-status-grid">
        {[
          ['due', 'Payment Due', sections.due.length, 'var(--rose)'],
          ['upcoming', 'Upcoming Commitments', sections.upcoming.length, 'var(--amber)'],
          ['paid', 'Paid', sections.paid.length, 'var(--emerald)'],
        ].map(([key, label, count, color]) => (
          <button key={key} className="card" aria-pressed={activeSection === key}
            onClick={() => setActiveSection(key)}
            style={{ cursor: 'pointer', textAlign: 'left', borderColor: activeSection === key ? color : 'var(--border)', boxShadow: activeSection === key ? `0 0 0 1px ${color}` : 'none' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase' }}>{label}</div>
            <div style={{ color, fontWeight: 800, fontSize: '1.6rem', marginTop: 4 }}>{count}</div>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">💸</div>
          <div className="empty-title">No {activeSection} trainer payouts</div>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Trainer</th><th>Programme</th><th>Course</th><th>Completed</th><th>Agreed Amount</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {rows.map(payout => (
                <tr key={payout.id}>
                  <td><div style={{ fontWeight: 600 }}>{payout.trainer.firstName} {payout.trainer.lastName}</div><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{payout.trainer.email}</div></td>
                  <td><span className="assessor-state-pill">{payout.programmeType === 'GENERAL' ? 'General' : payout.programmeType === 'INDUCTION' ? 'Induction' : 'Assessor training'}</span></td>
                  <td style={{ fontWeight: 600 }}>{payout.programme.title}</td>
                  <td>{payout.programme.endTime ? formatDate(payout.programme.endTime, payout.programme.timezone) : 'To be announced'}</td>
                  <td style={{ fontWeight: 800 }}>{formatCurrency(payout.amount)}</td>
                  <td><Badge value={payout.status} /></td>
                  <td>
                    {payout.status === 'DUE' && payout.paymentEligible ? (
                      <button className="btn btn-success btn-sm" onClick={() => { setPayTarget(payout); setProof(null); setRemarks(''); }}>
                        <CheckCircle size={14} /> Record Payment
                      </button>
                    ) : payout.status === 'PAID' ? (
                      <button className="btn btn-secondary btn-sm" onClick={() => openProof(payout)}>
                        <ExternalLink size={14} /> View Proof
                      </button>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Available after completion</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!payTarget} onClose={() => !saving && setPayTarget(null)} title="Record Trainer Payment">
        {payTarget && (
          <div>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>
              Record payment of <strong>{formatCurrency(payTarget.amount)}</strong> to{' '}
              <strong>{payTarget.trainer.firstName} {payTarget.trainer.lastName}</strong> for {payTarget.programme.title}.
            </p>
            <div className="form-group">
              <span className="form-label">Proof of Payment</span>
              <label className="file-upload">
                <input type="file" accept="image/png,image/jpeg"
                  onChange={event => setProof(event.target.files[0] || null)} />
                <Upload size={20} style={{ margin: '0 auto 8px', color: 'var(--text-muted)', display: 'block' }} />
                <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{proof ? proof.name : 'Choose a PNG or JPEG image'}</div>
              </label>
            </div>
            <div className="form-group" style={{ marginTop: 14 }}>
              <label className="form-label" htmlFor="payout-remarks">Payment Note (optional)</label>
              <textarea id="payout-remarks" className="form-input" maxLength="1000"
                value={remarks} onChange={event => setRemarks(event.target.value)} />
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 8 }}>
              The trainer will immediately see the paid status, payment date, and this proof.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button className="btn btn-secondary" disabled={saving} onClick={() => setPayTarget(null)}>Cancel</button>
              <button className="btn btn-success" disabled={saving || !proof} onClick={recordPayment}>
                {saving ? <InlineLoader /> : 'Confirm Payment'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
