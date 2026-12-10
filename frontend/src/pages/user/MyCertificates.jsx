import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CalendarDays, CreditCard, Download, Eye, FileDown, MessageSquare, Star, UserRound } from 'lucide-react';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import api from '../../api/axios';
import { useToast } from '../../components/ui/Toast';
import { formatDate, formatCurrency } from '../../utils/formatters';
import DataToolbar from '../../components/ui/DataToolbar';

export default function MyCertificates() {
  const [certs, setCerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('ISSUED_DESC');
  const [feedbackTarget, setFeedbackTarget] = useState(null);
  const [feedbackForm, setFeedbackForm] = useState(null);
  const [answers, setAnswers] = useState({});
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.get('/certificates/my')
      .then(response => setCerts(response.data.data))
      .catch(error => toast.error(error.response?.data?.message || 'Unable to load certificates.'))
      .finally(() => setLoading(false));
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const visibleCertificates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...certs]
      .filter(certificate => !query || [
        certificate.certificateNumber,
        certificate.recipientName,
        certificate.application?.training?.title,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .sort((first, second) => sort === 'ISSUED_ASC'
        ? new Date(first.issuedAt) - new Date(second.issuedAt)
        : new Date(second.issuedAt) - new Date(first.issuedAt));
  }, [certs, search, sort]);

  const openFeedback = async certificate => {
    setFeedbackTarget(certificate);
    setFeedbackForm(null);
    setAnswers({});
    setFeedbackLoading(true);
    try {
      const response = await api.get(`/feedback/certificate/${certificate.id}`);
      setFeedbackForm(response.data.data.form);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load the feedback form.');
      setFeedbackTarget(null);
    } finally {
      setFeedbackLoading(false);
    }
  };

  const submitFeedback = async () => {
    setSubmitting(true);
    try {
      await api.post(`/feedback/certificate/${feedbackTarget.id}`, {
        answers: feedbackForm.questions.map(question => ({ questionId: question.id, value: answers[question.id] ?? '' })),
      });
      toast.success('Feedback submitted. Your certificate and training material are now unlocked.');
      setFeedbackTarget(null);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">My Certificates</h1>
        <p className="page-subtitle">Your earned training certificates</p>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search training, participant, or certificate number"
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'ISSUED_DESC', label: 'Recently issued' },
          { value: 'ISSUED_ASC', label: 'Oldest issued' },
        ]}
        onClear={() => { setSearch(''); setSort('ISSUED_DESC'); }}
        resultCount={visibleCertificates.length}
        totalCount={certs.length}
      />

      {certs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🏆</div>
          <div className="empty-title">No certificates yet</div>
          <div className="empty-desc">Complete a training to receive your certificate</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px,1fr))', gap: 20 }}>
          {visibleCertificates.map(cert => (
            <div key={cert.id} className="card" style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.1) 0%, rgba(6,182,212,0.05) 100%)', border: '1px solid rgba(99,102,241,0.25)', position: 'relative', overflow: 'hidden' }}>
              <Award size={120} aria-hidden="true" style={{ position: 'absolute', top: -24, right: -24, opacity: 0.05 }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <div className="stat-icon indigo"><Award size={20} /></div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Certificate of Completion</div>
                  <code style={{ color: 'var(--indigo-light)', fontSize: '0.875rem', fontWeight: 700 }}>{cert.certificateNumber}</code>
                </div>
              </div>
              <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>{cert.application?.training?.title}</h3>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginBottom: 8 }}>
                Certificate for {cert.recipientName}
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span><CalendarDays size={14} /> Training: {formatDate(cert.trainingStartTime, cert.trainingTimezone)}</span>
                <span><Award size={14} /> Issued: {formatDate(cert.issuedAt)}</span>
                <span><UserRound size={14} /> By: {cert.issuedBy ? `${cert.issuedBy.firstName} ${cert.issuedBy.lastName}` : '—'}</span>
                <span><CreditCard size={14} /> Amount Paid: {formatCurrency(
                  cert.application?.payments?.filter(payment => payment.status === 'SUCCESS')
                    .reduce((total, payment) => total + Number(payment.amount), 0)
                )}</span>
              </div>

              {!cert.accessUnlocked ? (
                <button className="btn btn-primary btn-sm" style={{ marginTop: 16 }}
                  onClick={() => openFeedback(cert)}>
                  <MessageSquare size={14} /> Submit Feedback to Unlock
                </button>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16, position: 'relative' }}>
                  <a href={cert.certificateUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                    <Eye size={14} /> View Certificate
                  </a>
                  <a href={`${cert.certificateUrl}?download=1`} className="btn btn-secondary btn-sm">
                    <Download size={14} /> Download PDF
                  </a>
                  {cert.materials?.map(material => (
                    <a key={material.id} href={material.url} className="btn btn-secondary btn-sm">
                      <FileDown size={14} /> {material.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={!!feedbackTarget} onClose={() => !submitting && setFeedbackTarget(null)}
        title="Training Feedback">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Share your feedback for <strong>{feedbackTarget?.application?.training?.title}</strong> to
          unlock this participant&apos;s certificate and training materials.
        </p>
        {feedbackLoading ? <Loader /> : feedbackForm?.questions.map((question, index) => (
          <div className="form-group" style={{ marginTop: index ? 18 : 0 }} key={question.id}>
            <span className="form-label">{index + 1}. {question.prompt}{question.required ? ' *' : ''}</span>
            {question.type === 'STAR_RATING' && (
              <div style={{ display: 'flex', gap: 7 }} role="radiogroup" aria-label={question.prompt}>
                {[1, 2, 3, 4, 5].map(value => (
                  <button key={value} type="button" className="btn-icon" role="radio"
                    aria-checked={answers[question.id] === value} aria-label={`${value} star${value === 1 ? '' : 's'}`}
                    onClick={() => setAnswers(previous => ({ ...previous, [question.id]: value }))}>
                    <Star size={25} fill={value <= (answers[question.id] || 0) ? 'var(--amber)' : 'none'} color={value <= (answers[question.id] || 0) ? 'var(--amber)' : 'var(--text-muted)'} />
                  </button>
                ))}
              </div>
            )}
            {question.type === 'SINGLE_CHOICE' && question.options.map(option => (
              <label key={option} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <input type="radio" name={`question-${question.id}`} checked={answers[question.id] === option} onChange={() => setAnswers(previous => ({ ...previous, [question.id]: option }))} /> {option}
              </label>
            ))}
            {question.type === 'SHORT_PARAGRAPH' && (
              <>
                <textarea className="form-input" rows="4" value={answers[question.id] || ''} onChange={event => setAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} />
                <small style={{ color: 'var(--text-muted)' }}>{(answers[question.id] || '').trim().split(/\s+/).filter(Boolean).length}/100 words</small>
              </>
            )}
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn btn-primary" disabled={submitting || feedbackLoading || !feedbackForm}
            onClick={submitFeedback}>
            {submitting ? <InlineLoader /> : 'Submit Feedback & Unlock'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
