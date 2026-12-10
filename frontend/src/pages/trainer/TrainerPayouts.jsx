import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Loader from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';

export default function TrainerPayouts() {
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [programmeFilter, setProgrammeFilter] = useState('ALL');
  const toast = useToast();

  const totals = useMemo(() => ({
    due: payouts.filter(payout => payout.status === 'DUE' && payout.paymentEligible).reduce((sum, payout) => sum + Number(payout.amount), 0),
    upcoming: payouts.filter(payout => payout.status === 'DUE' && !payout.paymentEligible).reduce((sum, payout) => sum + Number(payout.amount), 0),
    paid: payouts.filter(payout => payout.status === 'PAID').reduce((sum, payout) => sum + Number(payout.amount), 0),
  }), [payouts]);

  const visiblePayouts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return payouts.filter(payout => (
      (!query || payout.programme?.title?.toLowerCase().includes(query))
      && (statusFilter === 'ALL' || payout.status === statusFilter)
      && (programmeFilter === 'ALL' || payout.programmeType === programmeFilter)
    ));
  }, [payouts, search, statusFilter, programmeFilter]);

  const load = useCallback(() => {
    setLoading(true);
    api.get('/trainer-payouts/my')
      .then(response => setPayouts(response.data.data))
      .catch(error => toast.error(error.response?.data?.message || 'Unable to load your payments.'))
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

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">My Payments</h1>
        <p className="page-subtitle">Compensation across your general, assessor-training, and induction assignments</p>
      </div>
      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search training payments"
        onClear={() => { setSearch(''); setStatusFilter('ALL'); setProgrammeFilter('ALL'); }}
        resultCount={visiblePayouts.length}
        totalCount={payouts.length}
      >
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter payout status">
          <option value="ALL">Due and paid</option>
          <option value="DUE">Due</option>
          <option value="PAID">Paid</option>
        </select>
        <select className="form-input data-toolbar-select" value={programmeFilter} onChange={event => setProgrammeFilter(event.target.value)} aria-label="Filter by programme">
          <option value="ALL">All programmes</option><option value="GENERAL">General trainings</option><option value="ASSESSOR_TRAINING">Assessor trainings</option><option value="INDUCTION">Induction courses</option>
        </select>
      </DataToolbar>
      <div className="application-status-grid">
        <div className="card"><div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>PAYMENT DUE</div><div style={{ color: 'var(--rose)', fontWeight: 800, fontSize: '1.6rem', marginTop: 5 }}>{formatCurrency(totals.due)}</div></div>
        <div className="card"><div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>UPCOMING COMMITMENTS</div><div style={{ color: 'var(--amber)', fontWeight: 800, fontSize: '1.6rem', marginTop: 5 }}>{formatCurrency(totals.upcoming)}</div></div>
        <div className="card"><div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>TOTAL PAID</div><div style={{ color: 'var(--emerald)', fontWeight: 800, fontSize: '1.6rem', marginTop: 5 }}>{formatCurrency(totals.paid)}</div></div>
      </div>

      {payouts.length === 0 ? (
        <div className="empty-state"><div className="empty-icon">💰</div><div className="empty-title">No trainer payment records yet</div></div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Programme</th><th>Course</th><th>Completed</th><th>Agreed Amount</th><th>Status</th><th>Paid At</th><th>Proof</th></tr></thead>
            <tbody>
              {visiblePayouts.map(payout => (
                <tr key={payout.id}>
                  <td>{payout.programmeType === 'GENERAL' ? 'General' : payout.programmeType === 'INDUCTION' ? 'Induction' : 'Assessor training'}</td>
                  <td style={{ fontWeight: 600 }}>{payout.programme.title}</td>
                  <td>{payout.programme.endTime ? formatDate(payout.programme.endTime, payout.programme.timezone) : 'To be announced'}</td>
                  <td style={{ fontWeight: 800 }}>{formatCurrency(payout.amount)}</td>
                  <td><Badge value={payout.status === 'DUE' && !payout.paymentEligible ? 'UPCOMING' : payout.status} /></td>
                  <td>{payout.paidAt ? formatDateTime(payout.paidAt, payout.programme.timezone) : 'Awaiting payment'}</td>
                  <td>
                    {payout.status === 'PAID' ? (
                      <button className="btn btn-secondary btn-sm" onClick={() => openProof(payout)}>
                        <ExternalLink size={14} /> View Proof
                      </button>
                    ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
