import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle, ChevronRight, XCircle, Eye, ExternalLink, CreditCard } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import LoadError from '../../components/ui/LoadError';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';
import TrainingTitle from '../../components/training/TrainingTitle';
import { useSearchParams } from 'react-router-dom';

export default function ManagePayments({ initialTrainingId = null, trainingContext = null, embedded = false, programmeWorkspace = false }) {
  const [loadError, setLoadError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedStatus = searchParams.get('status');
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [approveModal, setApproveModal] = useState(null);
  const [receivedAmount, setReceivedAmount] = useState('');
  const [approvalReason, setApprovalReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [actioning, setActioning] = useState(false);
  const [selectedTrainingId, setSelectedTrainingId] = useState(null);
  const [activeSection, setActiveSection] = useState('pending');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState(['ALL', 'PENDING', 'SUCCESS', 'FAILED'].includes(requestedStatus) ? requestedStatus : 'ALL');
  const [sort, setSort] = useState('DATE_DESC');
  const toast = useToast();

  const trainingGroups = useMemo(() => {
    const groups = new Map();
    const query = deferredSearch.trim().toLowerCase();
    payments
      .filter(payment => statusFilter === 'ALL' || payment.status === statusFilter)
      .filter(payment => !query || [
        payment.application?.user?.firstName,
        payment.application?.user?.lastName,
        payment.application?.user?.email,
        payment.application?.training?.title,
        payment.transactionId,
        payment.application?.applicationNumber,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .filter(payment => currencyFilter === 'ALL'
        || payment.application?.currency === currencyFilter)
      .forEach(payment => {
      const training = payment.application?.training;
      if (!training) return;
      if (!groups.has(training.id)) {
        groups.set(training.id, {
          training,
          payments: [],
          pending: [],
          success: [],
          failed: [],
        });
      }
      const group = groups.get(training.id);
      group.payments.push(payment);
      group[payment.status.toLowerCase()].push(payment);
    });
    return [...groups.values()].sort((first, second) => {
      if (sort === 'DATE_ASC') {
        return new Date(first.training.trainingDate) - new Date(second.training.trainingDate);
      }
      if (sort === 'TITLE') return first.training.title.localeCompare(second.training.title);
      return new Date(second.training.trainingDate) - new Date(first.training.trainingDate);
    });
  }, [payments, deferredSearch, currencyFilter, statusFilter, sort]);
  const selectedGroup = trainingGroups.find(group => group.training.id === selectedTrainingId)
    || (initialTrainingId && trainingContext ? { training: trainingContext, payments: [], pending: [], success: [], failed: [] } : null);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError('');
    api.get('/payments', { params: { trainingId: initialTrainingId || undefined } }).then(res => setPayments(res.data.data)).catch(() => setLoadError('Unable to load payments.')).finally(() => setLoading(false));
  }, [initialTrainingId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (initialTrainingId) setSelectedTrainingId(Number(initialTrainingId));
  }, [initialTrainingId]);
  useEffect(() => {
    if (['ALL', 'PENDING', 'SUCCESS', 'FAILED'].includes(requestedStatus)) setStatusFilter(requestedStatus);
  }, [requestedStatus]);

  const openApprove = (payment) => {
    setApproveModal(payment);
    setReceivedAmount(String(Number(payment.amount)));
    setApprovalReason('');
  };

  const handleApprove = async () => {
    const actualReceived = Number(receivedAmount);
    if (!Number.isFinite(actualReceived) || actualReceived <= 0 || actualReceived > Number(approveModal.amount)) {
      toast.error(`Enter an amount between 0.01 and ${formatCurrency(approveModal.amount, approveModal.application?.currency)}.`);
      return;
    }
    setActioning(true);
    try {
      const response = await api.patch(`/payments/${approveModal.id}/approve`, {
        receivedAmount: actualReceived,
        reason: approvalReason.trim() || undefined,
      });
      const remaining = response.data.data.application?.paymentSummary?.remaining;
      toast.success(remaining > 0
        ? `Payment recorded. ${formatCurrency(remaining, approveModal.application?.currency)} remains due.`
        : 'Payment approved in full!');
      setApproveModal(null);
      setDetail(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to approve.');
    } finally { setActioning(false); }
  };

  const handleReject = async () => {
    setActioning(true);
    try {
      await api.patch(`/payments/${rejectModal.id}/reject`, { remarks });
      toast.success('Payment rejected.');
      setRejectModal(null);
      setRemarks('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reject.');
    } finally { setActioning(false); }
  };

  const openDetail = (id) => {
    api.get(`/payments/${id}`).then(res => setDetail(res.data.data));
  };

  const openScreenshot = async (id) => {
    try {
      const response = await api.get(`/payments/${id}/screenshot`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error('Unable to load the payment screenshot.');
    }
  };

  const PaymentTable = ({ rows }) => rows.length === 0 ? (
    <div className="empty-state" style={{ padding: '42px 20px' }}>
      <div className="empty-icon"><CreditCard size={30} /></div>
      <div className="empty-title">No {activeSection} payments</div>
    </div>
  ) : (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Applicant</th><th>Installment</th><th>Verified / Fee</th><th>Remaining</th><th>Method</th><th>Transaction</th><th>Status</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.id}>
              <td>
                <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{p.application?.user?.firstName} {p.application?.user?.lastName}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{p.application?.user?.email}</div>
              </td>
              <td>
                <div style={{ fontWeight: 700 }}>{formatCurrency(p.amount, p.application?.currency)}</div>
                {p.status === 'SUCCESS' && (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Received {formatCurrency(p.receivedAmount, p.application?.currency)}</div>
                )}
              </td>
              <td style={{ fontSize: '0.8125rem' }}>
                <strong style={{ color: 'var(--emerald)' }}>{formatCurrency(p.application?.paymentSummary?.approved, p.application?.currency)}</strong>
                {' / '}{formatCurrency(p.application?.paymentSummary?.fee, p.application?.currency)}
              </td>
              <td style={{ fontWeight: 700, color: p.application?.paymentSummary?.remaining > 0 ? 'var(--rose)' : 'var(--emerald)' }}>
                {formatCurrency(p.application?.paymentSummary?.remaining, p.application?.currency)}
              </td>
              <td><Badge value={p.paymentMethod} /></td>
              <td><code style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{p.transactionId}</code></td>
              <td><Badge value={p.status} /></td>
              <td>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn-icon" title="View Details" onClick={() => openDetail(p.id)}><Eye size={14} /></button>
                  {p.status === 'PENDING' && (
                    <>
                      <button className="btn-icon" title="Approve" style={{ color: 'var(--emerald)' }} onClick={() => openApprove(p)}><CheckCircle size={14} /></button>
                      <button className="btn-icon" title="Reject" style={{ color: 'var(--rose)' }} onClick={() => { setRejectModal(p); setRemarks(''); }}><XCircle size={14} /></button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (loading) return <Loader />;
  if (loadError) return <LoadError message={loadError} onRetry={load}/>;

  return (
    <div>
      {!embedded && !programmeWorkspace && <div className="page-header">
        <h1 className="page-title">{selectedGroup ? <TrainingTitle training={selectedGroup.training} /> : 'Payments by Training'}</h1>
        <p className="page-subtitle">
          {selectedGroup
            ? `${selectedGroup.payments.length} payment submission${selectedGroup.payments.length === 1 ? '' : 's'}`
            : `${trainingGroups.length} training${trainingGroups.length === 1 ? '' : 's'} · ${payments.length} total payments`}
        </p>
      </div>}
      {programmeWorkspace && <div className="workspace-inline-actions"><div><strong>Participant payments</strong><span>Review payment evidence and approval status across all general trainings.</span></div></div>}

      {embedded && <div className="workspace-inline-actions"><div><strong>Participant payments</strong><span>Review receipts and record partial or complete payments for this training.</span></div></div>}

      {!embedded && <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search user, email, transaction ID, application, or training"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'DATE_DESC', label: 'Training date: latest' },
          { value: 'DATE_ASC', label: 'Training date: earliest' },
          { value: 'TITLE', label: 'Training title: A–Z' },
        ]}
        onClear={() => {
          setSearch(''); setCurrencyFilter('ALL'); setStatusFilter('ALL'); setSort('DATE_DESC');
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', 'ALL'); return next; });
        }}
        resultCount={trainingGroups.reduce((total, group) => total + group.payments.length, 0)}
        totalCount={payments.length}
      >
        <select className="form-input data-toolbar-select" value={currencyFilter} onChange={event => setCurrencyFilter(event.target.value)} aria-label="Filter payment currency">
          <option value="ALL">INR and USD</option>
          <option value="INR">INR</option>
          <option value="USD">USD</option>
        </select>
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => {
          setStatusFilter(event.target.value);
          setSelectedTrainingId(null);
          setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('status', event.target.value); return next; });
        }} aria-label="Filter payment status">
          <option value="ALL">All payment statuses</option>
          <option value="PENDING">Pending</option>
          <option value="SUCCESS">Successful</option>
          <option value="FAILED">Failed</option>
        </select>
      </DataToolbar>}

      {selectedGroup ? (
        <>
          {!embedded && <button className="btn btn-secondary btn-sm" style={{ marginBottom: 18 }} onClick={() => setSelectedTrainingId(null)}>
            <ArrowLeft size={14} /> All Trainings
          </button>}
          <div className="card" style={{ marginBottom: 18, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            {formatDate(selectedGroup.training.trainingDate, selectedGroup.training.timezone)}
            {selectedGroup.training.timezone ? ` · ${selectedGroup.training.timezone}` : ''}
            {' · '}<Badge value={selectedGroup.training.mode} type="mode" />
          </div>
          <div className="application-status-grid">
            {[
              ['pending', 'Pending', selectedGroup.pending.length, 'var(--amber)'],
              ['success', 'Approved', selectedGroup.success.length, 'var(--emerald)'],
              ['failed', 'Failed', selectedGroup.failed.length, 'var(--rose)'],
            ].map(([key, label, count, color]) => (
              <button key={key} className="card" aria-pressed={activeSection === key} onClick={() => setActiveSection(key)}
                style={{ cursor: 'pointer', textAlign: 'left', borderColor: activeSection === key ? color : 'var(--border)', boxShadow: activeSection === key ? `0 0 0 1px ${color}` : 'none' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ color, fontWeight: 800, fontSize: '1.6rem', marginTop: 4 }}>{count}</div>
              </button>
            ))}
          </div>
          <h2 style={{ fontSize: '1.05rem', marginBottom: 10, textTransform: 'capitalize' }}>{activeSection === 'success' ? 'Approved' : activeSection} Payments</h2>
          <PaymentTable rows={selectedGroup[activeSection]} />
        </>
      ) : trainingGroups.length === 0 ? (
        <div className="empty-state"><div className="empty-icon"><CreditCard size={32} /></div><div className="empty-title">No payments yet</div></div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Training</th><th>Date</th><th>Total</th><th>Pending</th><th>Approved</th><th>Failed</th><th>Open</th></tr></thead>
            <tbody>
              {trainingGroups.map(group => (
                <tr key={group.training.id}>
                  <td><div><TrainingTitle training={group.training} /></div><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{group.training.timezone}</div></td>
                  <td>{formatDate(group.training.trainingDate, group.training.timezone)}</td>
                  <td style={{ fontWeight: 800 }}>{group.payments.length}</td>
                  <td><span className="badge badge-pending">{group.pending.length}</span></td>
                  <td><span className="badge badge-approved">{group.success.length}</span></td>
                  <td><span className="badge badge-rejected">{group.failed.length}</span></td>
                  <td><button className="btn btn-secondary btn-sm" onClick={() => { setSelectedTrainingId(group.training.id); setActiveSection(statusFilter === 'ALL' ? 'pending' : statusFilter.toLowerCase()); }}>View Payments <ChevronRight size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Modal */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Payment Details" size="lg">
        {detail && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
              {[
                ['Applicant', `${detail.application?.user?.firstName} ${detail.application?.user?.lastName}`],
                ['Email', detail.application?.user?.email],
                ['Phone', detail.application?.user?.phone],
                ['GST Number', detail.application?.gstNumber],
                ['Training', <TrainingTitle key="training" training={detail.application?.training} />],
                ['Amount', formatCurrency(detail.amount, detail.application?.currency)],
                ['Actual Received', detail.status === 'SUCCESS' ? formatCurrency(detail.receivedAmount, detail.application?.currency) : 'Not verified'],
                ['Application Fee', formatCurrency(detail.application?.paymentSummary?.baseFee, detail.application?.currency)],
                ['GST', `${formatCurrency(detail.application?.paymentSummary?.gstAmount, detail.application?.currency)} (${detail.application?.paymentSummary?.gstRate ?? 0}%)`],
                ['Training Fee', formatCurrency(detail.application?.paymentSummary?.fee, detail.application?.currency)],
                ['Verified Total', formatCurrency(detail.application?.paymentSummary?.approved, detail.application?.currency)],
                ['Pending Total', formatCurrency(detail.application?.paymentSummary?.pending, detail.application?.currency)],
                ['Remaining Balance', formatCurrency(detail.application?.paymentSummary?.remaining, detail.application?.currency)],
                ['Method', detail.paymentMethod],
                ['Transaction ID', detail.transactionId],
                ['Paid At', formatDateTime(detail.paidAt)],
                ['Status', <Badge key="s" value={detail.status} />],
                ['Remarks', detail.remarks],
              ].map(([label, value]) => (
                <div key={label} style={{ fontSize: '0.875rem' }}>
                  <div style={{ color: 'var(--text-muted)', marginBottom: 3 }}>{label}</div>
                  <div style={{ fontWeight: 500 }}>{value || '—'}</div>
                </div>
              ))}
            </div>
            {detail.screenshotUrl && (
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: 8 }}>Payment Screenshot</div>
                <button type="button" onClick={() => openScreenshot(detail.id)} className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', gap: 6 }}>
                  <ExternalLink size={13} /> View Screenshot
                </button>
              </div>
            )}
            {detail.status === 'PENDING' && (
              <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                <button className="btn btn-success" disabled={actioning} onClick={() => openApprove(detail)}>
                  <CheckCircle size={15} /> Review & Approve
                </button>
                <button className="btn btn-danger" onClick={() => { setRejectModal(detail); setDetail(null); }}>
                  <XCircle size={15} /> Reject
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!approveModal} onClose={() => !actioning && setApproveModal(null)} title="Record Payment Received">
        {approveModal && (
          <div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 16 }}>
              The user submitted proof for <strong>{formatCurrency(approveModal.amount, approveModal.application?.currency)}</strong>. Enter the amount that actually reached the account.
            </p>
            <div className="form-group">
              <label className="form-label" htmlFor="actual-received">Actual Amount Received</label>
              <input id="actual-received" className="form-input" type="number" min="0.01"
                max={Number(approveModal.amount)} step="0.01" value={receivedAmount}
                onChange={event => setReceivedAmount(event.target.value)} />
              {Number(receivedAmount) > 0 && Number(receivedAmount) < Number(approveModal.amount) && (
                <div style={{ color: 'var(--amber)', fontSize: '0.8125rem', marginTop: 6 }}>
                  Short by {formatCurrency(Number(approveModal.amount) - Number(receivedAmount), approveModal.application?.currency)}. This will remain payable by the user.
                </div>
              )}
            </div>
            <div className="form-group" style={{ marginTop: 14 }}>
              <label className="form-label" htmlFor="approval-note">Verification Note (optional)</label>
              <textarea id="approval-note" className="form-input" maxLength="1000"
                value={approvalReason} onChange={event => setApprovalReason(event.target.value)}
                placeholder="For example: amount confirmed in bank statement" />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button className="btn btn-secondary" disabled={actioning} onClick={() => setApproveModal(null)}>Cancel</button>
              <button className="btn btn-success" disabled={actioning || !receivedAmount} onClick={handleApprove}>
                {actioning ? <InlineLoader /> : <><CheckCircle size={15} /> Confirm Received Amount</>}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Confirm */}
      <Modal open={!!rejectModal} onClose={() => setRejectModal(null)} title="Reject Payment">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 14, fontSize: '0.875rem' }}>Provide a reason for rejection (optional):</p>
        <textarea className="form-input" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="e.g., Invalid transaction ID..." style={{ marginBottom: 16 }} />
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={() => setRejectModal(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={handleReject} disabled={actioning}>{actioning ? <InlineLoader /> : 'Reject Payment'}</button>
        </div>
      </Modal>
    </div>
  );
}
