import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, RefreshCw, Upload } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import api from '../../api/axios';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import PaymentQrPanel from '../../components/payment/PaymentQrPanel';
import DataToolbar from '../../components/ui/DataToolbar';

const PAYMENT_METHODS = ['UPI', 'NET_BANKING'];
const emptyForm = { paymentMethod: 'UPI', transactionId: '', screenshot: null };

export default function MyPayments() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paymentModal, setPaymentModal] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const toast = useToast();

  const applications = useMemo(() => {
    const unique = new Map();
    payments.forEach(payment => {
      const application = payment.application;
      if (application && !unique.has(application.id)) unique.set(application.id, application);
    });
    return [...unique.values()];
  }, [payments]);

  const visiblePayments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return payments.filter(payment => (
      (!query || [
        payment.application?.training?.title,
        payment.transactionId,
        payment.application?.applicationNumber,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      && (statusFilter === 'ALL' || payment.status === statusFilter)
    ));
  }, [payments, search, statusFilter]);

  const load = useCallback(() => {
    setLoading(true);
    api.get('/payments/my')
      .then(response => setPayments(response.data.data))
      .catch(error => toast.error(error.response?.data?.message || 'Unable to load payments.'))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const openInstallment = (application) => {
    const available = Math.max(0, application.paymentSummary.remaining - application.paymentSummary.pending);
    setForm(emptyForm);
    setPaymentModal({ type: 'installment', application, available });
  };

  const openRetry = (payment) => {
    setForm(emptyForm);
    setPaymentModal({ type: 'retry', payment, application: payment.application, available: Number(payment.amount) });
  };

  const closeModal = () => {
    if (submitting) return;
    setPaymentModal(null);
    setForm(emptyForm);
  };

  const submit = async () => {
    if (
      !form.transactionId.trim()
      || !form.screenshot
    ) {
      toast.error('Enter a valid amount, transaction ID, and screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const body = new FormData();
      if (paymentModal.type === 'installment') {
        body.append('applicationId', String(paymentModal.application.id));
      }
      body.append('paymentMethod', form.paymentMethod);
      body.append('transactionId', form.transactionId.trim());
      body.append('screenshot', form.screenshot);

      if (paymentModal.type === 'retry') {
        await api.patch(`/payments/${paymentModal.payment.id}/retry`, body);
      } else {
        await api.post('/payments', body);
      }
      toast.success(paymentModal.type === 'retry' ? 'Payment resubmitted.' : 'Installment submitted for verification.');
      setPaymentModal(null);
      setForm(emptyForm);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Payment submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">My Payments</h1>
        <p className="page-subtitle">Submit installments and track verified balances</p>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search training, transaction ID, or application"
        onClear={() => { setSearch(''); setStatusFilter('ALL'); }}
        resultCount={visiblePayments.length}
        totalCount={payments.length}
      >
        <select className="form-input data-toolbar-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter payment status">
          <option value="ALL">All payment statuses</option>
          <option value="PENDING">Pending</option>
          <option value="SUCCESS">Successful</option>
          <option value="FAILED">Failed</option>
        </select>
      </DataToolbar>

      {applications.length > 0 && (
        <div className="application-status-grid">
          {applications.map(application => {
            const summary = application.paymentSummary;
            const available = Math.max(0, summary.remaining - summary.pending);
            return (
              <div className="card" key={application.id}>
                <div style={{ fontWeight: 700, marginBottom: 12 }}>{application.training?.title}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.8125rem' }}>
                  <div><span style={{ color: 'var(--text-muted)' }}>Application fee</span><div style={{ fontWeight: 700 }}>{formatCurrency(summary.baseFee, application.currency)}</div></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>GST ({summary.gstRate}%)</span><div style={{ fontWeight: 700 }}>{formatCurrency(summary.gstAmount, application.currency)}</div></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Total payable</span><div style={{ fontWeight: 700 }}>{formatCurrency(summary.fee, application.currency)}</div></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Verified</span><div style={{ fontWeight: 700, color: 'var(--emerald)' }}>{formatCurrency(summary.approved, application.currency)}</div></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Pending</span><div style={{ fontWeight: 700, color: 'var(--amber)' }}>{formatCurrency(summary.pending, application.currency)}</div></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Remaining</span><div style={{ fontWeight: 700, color: summary.remaining > 0 ? 'var(--rose)' : 'var(--emerald)' }}>{formatCurrency(summary.remaining, application.currency)}</div></div>
                </div>
                <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Badge value={summary.state} />
                  {available > 0 && (
                    <button className="btn btn-primary btn-sm" onClick={() => openInstallment(application)}>
                      <PlusCircle size={13} /> Pay Remaining
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {payments.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">💳</div>
          <div className="empty-title">No payments yet</div>
          <div className="empty-desc">Payments appear here after you apply for a paid training.</div>
        </div>
      ) : (
        <>
          <div className="section-header"><span className="section-title">Payment History</span></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Training</th><th>Amount</th><th>Method</th><th>Transaction ID</th><th>Paid At</th><th>Status</th><th>Remarks</th><th>Action</th></tr>
              </thead>
              <tbody>
                {visiblePayments.map(payment => (
                  <tr key={payment.id}>
                    <td style={{ fontSize: '0.875rem', fontWeight: 600 }}>{payment.application?.training?.title}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{formatCurrency(payment.amount, payment.application?.currency)}</div>
                      {payment.status === 'SUCCESS' && (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Received {formatCurrency(payment.receivedAmount, payment.application?.currency)}</div>
                      )}
                    </td>
                    <td><Badge value={payment.paymentMethod} /></td>
                    <td><code style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{payment.transactionId}</code></td>
                    <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(payment.paidAt)}</td>
                    <td><Badge value={payment.status} /></td>
                    <td style={{ fontSize: '0.8125rem', color: 'var(--rose)' }}>{payment.remarks || '—'}</td>
                    <td>
                      {payment.status === 'FAILED' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => openRetry(payment)}>
                          <RefreshCw size={13} /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal open={!!paymentModal} onClose={closeModal}
        title={paymentModal?.type === 'retry' ? 'Retry Payment' : 'Submit Installment'}
        size={form.paymentMethod === 'NET_BANKING' ? 'xl' : 'lg'}>
        {paymentModal && (
          <div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {paymentModal.application.training?.title} · Available balance {formatCurrency(paymentModal.available)}
            </p>
            <div className={`payment-dialog-grid ${form.paymentMethod === 'NET_BANKING' ? 'payment-dialog-grid-bank' : ''}`}>
              <PaymentQrPanel
                amount={paymentModal.available}
                currency={paymentModal.application.currency}
                paymentMethod={form.paymentMethod}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
              <span className="form-label">Amount to Pay</span>
              <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--indigo-light)' }}>
                {formatCurrency(paymentModal.available)}
              </div>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
                The amount is calculated automatically and cannot be changed.
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="installment-method">Payment Method</label>
              <select id="installment-method" className="form-input" value={form.paymentMethod}
                onChange={event => setForm(previous => ({ ...previous, paymentMethod: event.target.value }))}>
                {PAYMENT_METHODS.map(method => <option key={method} value={method}>{method}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="installment-transaction">Transaction ID</label>
              <input id="installment-transaction" className="form-input" maxLength="100"
                value={form.transactionId}
                onChange={event => setForm(previous => ({ ...previous, transactionId: event.target.value }))} />
            </div>
            <div className="form-group">
              <span className="form-label">Payment Screenshot</span>
              <label className="file-upload">
                <input type="file" accept="image/png,image/jpeg"
                  onChange={event => setForm(previous => ({ ...previous, screenshot: event.target.files[0] || null }))} />
                <Upload size={20} style={{ margin: '0 auto 8px', color: 'var(--text-muted)', display: 'block' }} />
                <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                  {form.screenshot ? form.screenshot.name : 'Choose a payment screenshot'}
                </div>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" disabled={submitting} onClick={closeModal}>Cancel</button>
              <button className="btn btn-primary" disabled={submitting} onClick={submit}>
                {submitting ? <InlineLoader /> : 'Submit for Verification'}
              </button>
            </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
