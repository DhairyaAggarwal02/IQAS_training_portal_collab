import { useCallback, useEffect, useState } from 'react';
import { QrCode, Upload } from 'lucide-react';
import api from '../../api/axios';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { formatDateTime } from '../../utils/formatters';

const emptyForm = {
  recipientName: '',
  upiId: '',
  instructions: '',
  isEnabled: false,
  bankAccountName: '',
  bankAddress: '',
  bankAccountNumber: '',
  bankIfsc: '',
  bankDetailsEnabled: false,
  removeQr: false,
};

export default function PaymentSettings() {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [qrFile, setQrFile] = useState(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/payment-settings');
      const data = response.data.data;
      setSettings(data);
      setForm({
        recipientName: data.recipientName || '',
        upiId: data.upiId || '',
        instructions: data.instructions || '',
        isEnabled: data.isEnabled,
        bankAccountName: data.bankAccountName || '',
        bankAddress: data.bankAddress || '',
        bankAccountNumber: data.bankAccountNumber || '',
        bankIfsc: data.bankIfsc || '',
        bankDetailsEnabled: data.bankDetailsEnabled,
        removeQr: false,
      });
      setQrFile(null);
      setReason('');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load payment settings.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const requestSave = () => {
    if (!reason.trim()) {
      toast.error('A change reason is required.');
      return;
    }
    if (form.isEnabled && (!form.recipientName.trim() || !form.upiId.trim())) {
      toast.error('Recipient name and UPI ID are required when QR payments are enabled.');
      return;
    }
    if (form.isEnabled && !settings?.hasQr && !qrFile) {
      toast.error('Upload a QR image before enabling payments.');
      return;
    }
    if (form.bankDetailsEnabled && (
      !form.bankAccountName.trim() || !form.bankAddress.trim()
      || !form.bankAccountNumber.trim() || !form.bankIfsc.trim()
    )) {
      toast.error('Complete all Net Banking details before enabling them.');
      return;
    }
    setConfirmOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = new FormData();
      body.append('recipientName', form.recipientName.trim());
      body.append('upiId', form.upiId.trim());
      body.append('instructions', form.instructions.trim());
      body.append('isEnabled', String(form.isEnabled));
      body.append('bankAccountName', form.bankAccountName.trim());
      body.append('bankAddress', form.bankAddress.trim());
      body.append('bankAccountNumber', form.bankAccountNumber.trim());
      body.append('bankIfsc', form.bankIfsc.trim());
      body.append('bankDetailsEnabled', String(form.bankDetailsEnabled));
      body.append('removeQr', String(form.removeQr));
      body.append('reason', reason.trim());
      body.append('totpCode', totpCode.trim());
      if (qrFile) body.append('qr', qrFile);
      await api.patch('/payment-settings', body);
      toast.success('Global payment settings updated.');
      setConfirmOpen(false);
      setTotpCode('');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to verify the authenticator code or update payment settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Payment Settings</h1>
        <p className="page-subtitle">Manage the global UPI and Net Banking details shown in user payment windows</p>
      </div>

      <div className="payment-settings-grid">
        <section className="card">
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <QrCode size={18} /> Current QR
          </h2>
          {settings?.qrUrl && !form.removeQr ? (
            <img className="payment-qr-image" src={settings.qrUrl} alt="Current global payment QR" />
          ) : (
            <div className="empty-state" style={{ padding: 28 }}>
              <div className="empty-icon"><QrCode size={28} /></div>
              <div className="empty-title">No QR configured</div>
            </div>
          )}
          <div style={{ marginTop: 14 }}>
            <span className={`badge ${settings?.isEnabled ? 'badge-approved' : 'badge-rejected'}`}>
              {settings?.isEnabled ? 'ENABLED' : 'DISABLED'}
            </span>
          </div>
          {settings?.updatedAt && (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 12 }}>
              Last updated {formatDateTime(settings.updatedAt)}
              {settings.updatedBy ? ` by ${settings.updatedBy.firstName} ${settings.updatedBy.lastName}` : ''}
            </div>
          )}
        </section>

        <section className="card">
          <div className="form-group">
            <label className="form-label" htmlFor="payment-recipient">Recipient Name *</label>
            <input id="payment-recipient" className="form-input" maxLength={160}
              value={form.recipientName}
              onChange={event => setForm(previous => ({ ...previous, recipientName: event.target.value }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="payment-upi">UPI ID *</label>
            <input id="payment-upi" className="form-input" maxLength={160}
              value={form.upiId}
              onChange={event => setForm(previous => ({ ...previous, upiId: event.target.value }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="payment-instructions">Payment Instructions</label>
            <textarea id="payment-instructions" className="form-input" maxLength={1000}
              value={form.instructions}
              onChange={event => setForm(previous => ({ ...previous, instructions: event.target.value }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <span className="form-label">Replace QR Image</span>
            <label className="file-upload">
              <input type="file" accept="image/png,image/jpeg,image/webp"
                onChange={event => {
                  setQrFile(event.target.files[0] || null);
                  setForm(previous => ({ ...previous, removeQr: false }));
                }} />
              <Upload size={20} style={{ margin: '0 auto 8px', color: 'var(--text-muted)', display: 'block' }} />
              <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                {qrFile ? qrFile.name : 'Choose PNG, JPEG, or WebP (maximum 2 MB)'}
              </div>
            </label>
          </div>
          {settings?.hasQr && (
            <label style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 14, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={form.removeQr}
                onChange={event => setForm(previous => ({
                  ...previous,
                  removeQr: event.target.checked,
                  isEnabled: event.target.checked ? false : previous.isEnabled,
                }))} />
              Remove the current QR
            </label>
          )}
          <label style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 14, color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={form.isEnabled}
              onChange={event => setForm(previous => ({ ...previous, isEnabled: event.target.checked }))} />
            Show QR payment details to users
          </label>
          <hr className="divider" style={{ margin: '22px 0' }} />
          <h2 className="section-title">Net Banking Details</h2>
          <div className="form-group">
            <label className="form-label" htmlFor="bank-account-name">Account Name *</label>
            <input id="bank-account-name" className="form-input" maxLength={160}
              value={form.bankAccountName}
              onChange={event => setForm(previous => ({ ...previous, bankAccountName: event.target.value }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="bank-address">Bank / Branch Address *</label>
            <textarea id="bank-address" className="form-input" maxLength={500}
              value={form.bankAddress}
              onChange={event => setForm(previous => ({ ...previous, bankAddress: event.target.value }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="bank-account-number">Account Number *</label>
            <input id="bank-account-number" className="form-input" maxLength={100}
              value={form.bankAccountNumber}
              onChange={event => setForm(previous => ({ ...previous, bankAccountNumber: event.target.value.replace(/\s/g, '') }))} />
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="bank-ifsc">RTGS / NEFT IFSC *</label>
            <input id="bank-ifsc" className="form-input" maxLength={50}
              value={form.bankIfsc}
              onChange={event => setForm(previous => ({ ...previous, bankIfsc: event.target.value.toUpperCase().replace(/\s/g, '') }))} />
          </div>
          <label style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 14, color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={form.bankDetailsEnabled}
              onChange={event => setForm(previous => ({ ...previous, bankDetailsEnabled: event.target.checked }))} />
            Show Net Banking details to users
          </label>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="payment-change-reason">Change Reason *</label>
            <textarea id="payment-change-reason" className="form-input" maxLength={1000}
              value={reason} onChange={event => setReason(event.target.value)}
              placeholder="Explain why the global payment details are changing." />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
            <button className="btn btn-primary" onClick={requestSave}>Review & Save</button>
          </div>
        </section>
      </div>

      <Modal open={confirmOpen} onClose={() => !saving && setConfirmOpen(false)} title="Confirm Global Payment Change">
        <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          This change will affect every payment window immediately. Existing payment records will not be changed. Your current authenticator code is required to authorize it.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="payment-totp-code">Authenticator code *</label>
          <input id="payment-totp-code" className="form-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totpCode} onChange={event => setTotpCode(event.target.value.replace(/\D/g, ''))} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button className="btn btn-secondary" disabled={saving} onClick={() => setConfirmOpen(false)}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || totpCode.length !== 6} onClick={save}>
            {saving ? <InlineLoader /> : 'Verify Code & Apply'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
