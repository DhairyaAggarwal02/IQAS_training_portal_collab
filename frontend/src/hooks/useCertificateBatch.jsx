import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import Modal from '../components/ui/Modal';

const terminal = status => ['COMPLETED', 'FAILED', 'CANCELLED'].includes(status);

export default function useCertificateBatch(kind, onComplete) {
  const key = `iqas-certificate-batch:${kind}`;
  const [jobId, setJobId] = useState(() => sessionStorage.getItem(key));
  const [job, setJob] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const completeRef = useRef(onComplete);
  const notified = useRef(null);
  completeRef.current = onComplete;

  useEffect(() => {
    if (!jobId) return;
    let disposed = false;
    let timer;
    const refresh = async () => {
      try {
        const { data } = await api.get(`/certificates/jobs/${jobId}`);
        if (disposed) return;
        setJob(data.data);
        setError('');
        if (terminal(data.data.status)) {
          if (notified.current !== jobId) {
            notified.current = jobId;
            await completeRef.current?.();
          }
          return;
        }
      } catch (failure) {
        if (disposed) return;
        setError(failure.response?.data?.message || 'Unable to refresh progress. Reconnecting…');
        if ([401, 403, 404].includes(failure.response?.status)) {
          sessionStorage.removeItem(key);
          return;
        }
      }
      if (!disposed) timer = setTimeout(refresh, 5000);
    };
    refresh();
    return () => { disposed = true; clearTimeout(timer); };
  }, [jobId, key]);

  const queue = async () => {
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post('/certificates/jobs', { kind, ids: preview.ids, requestKey: preview.requestKey });
      sessionStorage.setItem(key, data.data.id);
      setJob(data.data);
      setJobId(data.data.id);
      setPreview(null);
    } catch (failure) {
      setError(failure.response?.data?.message || 'Unable to start. You can safely retry this request.');
    } finally { setSubmitting(false); }
  };
  const start = ids => {
    if (jobId && (!job || !terminal(job.status))) {
      setError('A certificate operation is already running. Wait for its outcome before starting another.');
      return;
    }
    setError('');
    setPreview({ ids: [...new Set(ids)], requestKey: crypto.randomUUID() });
  };
  const items = job?.result?.items || [];
  const failed = items.filter(item => item.status === 'FAILED');
  const done = job && terminal(job.status);
  const dismiss = () => { sessionStorage.removeItem(key); setJobId(null); setJob(null); setError(''); };

  const panel = <>
    <Modal open={Boolean(preview)} onClose={() => !submitting && setPreview(null)} title="Confirm certificate operation">
      <div className="modal-body">
        <p>{kind === 'GENERAL_ISSUE' ? 'Issue certificates for' : 'Generate unsigned PDFs for'} {preview?.ids.length || 0} selected {kind === 'GENERAL_ISSUE' ? 'application(s)' : 'participant(s)'}?</p>
        <p>Each record is checked before processing. Ineligible records will be listed separately; successful records will not be undone.</p>
        {kind === 'GENERAL_ISSUE' && <p>An organisation application may contain several certificate recipients.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="modal-footer">
        <button className="btn btn-secondary" disabled={submitting} onClick={() => setPreview(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={submitting || !preview?.ids.length} onClick={queue}>{submitting ? 'Starting…' : 'Confirm and start'}</button>
      </div>
    </Modal>
    {jobId && <section className="card" style={{ padding: '1rem', marginBottom: '1rem' }} aria-label="Certificate operation">
      <h3>{done ? 'Certificate operation finished' : 'Preparing certificates'}</h3>
      <p role="status">{items.length} of {job?.result?.total || '…'} records processed. {items.length - failed.length} successful{failed.length ? `, ${failed.length} need attention` : ''}.</p>
      {!done && <p>You can leave this page. Work continues in the background; progress will be restored when you return.</p>}
      {error && <p role="alert">{error}</p>}
      {job?.lastError && <p role="alert">{job.lastError}</p>}
      {items.length > 0 && <details><summary>View record outcomes</summary><ul>{items.map(item => <li key={item.id}>Record #{item.id}: {item.message}</li>)}</ul></details>}
      {(done || (error && !job)) && <button className="btn btn-secondary btn-sm" onClick={dismiss}>Dismiss summary</button>}
    </section>}
  </>;
  return { start, panel, busy: submitting || Boolean(jobId && !done) };
}
