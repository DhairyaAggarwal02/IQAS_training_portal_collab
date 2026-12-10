import { useEffect, useState } from 'react';
import { Building2, Copy, QrCode } from 'lucide-react';
import { useToast } from '../ui/Toast';
import { formatCurrency } from '../../utils/formatters';
import api from '../../api/axios';

export default function PaymentQrPanel({ amount, currency = 'INR', paymentMethod = 'UPI', settingsEndpoint = '/payment-settings' }) {
  const toast = useToast();
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (currency !== 'INR') return;
    let active = true;
    api.get(settingsEndpoint)
      .then(response => { if (active) setSettings(response.data.data); })
      .catch(() => { if (active) setSettings({ isEnabled: false }); });
    return () => { active = false; };
  }, [currency, settingsEndpoint]);

  if (currency !== 'INR') {
    return (
      <div className="payment-instructions">
        Use the international payment instructions supplied by IQAS and pay exactly{' '}
        <strong>{formatCurrency(amount, currency)}</strong>.
      </div>
    );
  }

  const copyUpi = async () => {
    try {
      await navigator.clipboard.writeText(settings.upiId);
      toast.success('UPI ID copied.');
    } catch {
      toast.error('Unable to copy the UPI ID.');
    }
  };

  if (paymentMethod === 'NET_BANKING') {
    return (
      <div className="payment-qr-panel payment-bank-panel">
        <div className="payment-qr-heading"><Building2 size={18} /> Pay by Net Banking</div>
        {!settings ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Loading current bank details…</div>
        ) : settings.bankDetailsEnabled ? (
          <dl className="payment-bank-details">
            <dt style={{ color: 'var(--text-muted)' }}>Name</dt><dd style={{ margin: 0, fontWeight: 700 }}>{settings.bankAccountName}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>Address</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{settings.bankAddress}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>Account number</dt><dd style={{ margin: 0, fontWeight: 700 }}>{settings.bankAccountNumber}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>RTGS / NEFT IFSC</dt><dd style={{ margin: 0, fontWeight: 700 }}>{settings.bankIfsc}</dd>
          </dl>
        ) : (
          <div style={{ color: 'var(--amber)', fontSize: '0.8125rem' }}>
            Net Banking details are currently unavailable. Contact IQAS for payment instructions.
          </div>
        )}
        <div className="payment-exact-amount">
          Pay exactly <strong>{formatCurrency(amount, 'INR')}</strong>. Then enter the transaction reference and upload proof.
        </div>
      </div>
    );
  }

  return (
    <div className="payment-qr-panel">
      <div className="payment-qr-heading"><QrCode size={18} /> Pay by UPI</div>
      {!settings ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Loading current payment details…</div>
      ) : settings.isEnabled && settings.qrUrl ? (
        <>
          <img
            className="payment-qr-image"
            src={settings.qrUrl}
            alt={`Payment QR code${settings.recipientName ? ` for ${settings.recipientName}` : ''}`}
          />
          {settings.recipientName && <div className="payment-qr-recipient">{settings.recipientName}</div>}
        </>
      ) : (
        <div style={{ color: 'var(--amber)', fontSize: '0.8125rem' }}>
          QR payment is currently unavailable. Contact IQAS for payment instructions.
        </div>
      )}
      {settings?.isEnabled && settings.upiId && (
        <button type="button" className="payment-upi-copy" onClick={copyUpi}>
          <span>{settings.upiId}</span><Copy size={14} />
        </button>
      )}
      {settings?.isEnabled && settings.instructions && (
        <div className="payment-instructions">{settings.instructions}</div>
      )}
      <div className="payment-exact-amount">
        Pay exactly <strong>{formatCurrency(amount, 'INR')}</strong>. Then enter the transaction ID and upload proof.
      </div>
    </div>
  );
}
