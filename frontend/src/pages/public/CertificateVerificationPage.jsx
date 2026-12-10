import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Award, CheckCircle2, XCircle } from 'lucide-react';
import api from '../../api/axios';
import Loader from '../../components/ui/Loader';
import { formatDate } from '../../utils/formatters';

export default function CertificateVerificationPage({ assessor = false }) {
  const { token } = useParams();
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(assessor ? `/assessor-programme/public/certificates/${encodeURIComponent(token)}` : `/certificates/verify/${encodeURIComponent(token)}`)
      .then(response => setCertificate(response.data.data))
      .catch(requestError => setError(requestError.response?.data?.message || 'Certificate could not be verified.'));
  }, [token, assessor]);

  if (!certificate && !error) return <Loader fullPage />;
  return (
    <div className="auth-page" style={{ paddingBlock: 32 }}>
      <div className="auth-card" style={{ maxWidth: 760, textAlign: 'center' }}>
        <div className="auth-logo">IQAS</div>
        {error ? (
          <>
            <XCircle size={48} color="var(--rose)" />
            <h1 style={{ marginTop: 14 }}>Certificate not verified</h1>
            <p className="form-error">{error}</p>
          </>
        ) : (
          <>
            {['VALID','ISSUED'].includes(certificate.status)
              ? <CheckCircle2 size={48} color="var(--emerald)" />
              : <XCircle size={48} color="var(--rose)" />}
            <h1 style={{ marginTop: 14 }}>
              {['VALID','ISSUED'].includes(certificate.status) ? 'Valid IQAS Certificate' : certificate.internal ? 'IQAS Internal Certificate Record' : 'Certificate Awaiting Issue'}
            </h1>
            <div className="card" style={{ textAlign: 'left', marginTop: 20 }}>
              <p><Award size={16} style={{ verticalAlign: 'middle' }} /> <strong>{certificate.certificateNumber}</strong></p>
              <p style={{ marginTop: 10 }}><strong>Recipient:</strong> {certificate.recipientName}</p>
              <p style={{ marginTop: 8 }}><strong>Training:</strong> {certificate.trainingTitle || certificate.courseTitle}</p>
              <p style={{ marginTop: 8 }}><strong>Issued:</strong> {formatDate(certificate.issuedAt)}</p>
            </div>
            {certificate.certificateUrl && (
              <a className="btn btn-primary" href={certificate.certificateUrl}
                target="_blank" rel="noreferrer" style={{ marginTop: 18 }}>
                View Certificate
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}
