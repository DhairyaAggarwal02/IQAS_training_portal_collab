import { useEffect, useState } from 'react';
import { Copy, Download, Mail, Plus, ShieldCheck } from 'lucide-react';
import api from '../../api/axios';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { formatDateTime } from '../../utils/formatters';

export default function TrainerVerifications() {
  const [items, setItems] = useState([]);
  const [profileChanges, setProfileChanges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ firstName: '', lastName: '', email: '', note: '' });
  const [invitationUrl, setInvitationUrl] = useState('');
  const [invitationTrainer, setInvitationTrainer] = useState(null);
  const [invitationEmailSent, setInvitationEmailSent] = useState(false);
  const [review, setReview] = useState(null);
  const [changeReview, setChangeReview] = useState(null);
  const [decision, setDecision] = useState('VERIFIED');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const load = () => Promise.all([
    api.get('/v1/trainer-onboarding/verifications'),
    api.get('/v1/trainer-onboarding/profile-changes'),
  ]).then(([verifications, changes]) => {
    setItems(verifications.data.data);
    setProfileChanges(changes.data.data);
  }).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const createInvitation = async event => {
    event.preventDefault(); setSaving(true);
    try {
      const response = await api.post('/v1/trainer-onboarding/invitations', invite);
      setInvitationUrl(response.data.data.invitationUrl);
      setInvitationTrainer(response.data.data.trainer);
      setInvitationEmailSent(response.data.data.emailSent);
      toast.success('Trainer invitation created. Copy the link or send it by email.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to create invitation.'); }
    finally { setSaving(false); }
  };
  const submitReview = async () => {
    setSaving(true);
    try {
      await api.patch(`/v1/trainer-onboarding/verifications/${review.id}`, { decision, reason });
      toast.success('Verification decision saved.'); setReview(null); setReason(''); load();
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to review trainer.'); }
    finally { setSaving(false); }
  };
  const downloadResume = async trainer => {
    try {
      const response = await api.get(`/v1/trainer-onboarding/verifications/${trainer.id}/resume`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a'); anchor.href = url;
      anchor.download = trainer.trainerProfile.resumeOriginalName || 'trainer-resume.pdf'; anchor.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Unable to download this resume.'); }
  };
  const createCorrectionLink = async trainer => {
    try {
      const response = await api.post(`/v1/trainer-onboarding/verifications/${trainer.id}/correction-invitation`);
      setInvitationUrl(response.data.data.invitationUrl);
      setInvitationTrainer(null);
      setInvitationEmailSent(false);
      setInviteOpen(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to create correction link.');
    }
  };
  const reinviteTrainer = async trainer => {
    setSaving(true);
    try {
      const response = await api.post('/v1/trainer-onboarding/invitations', {
        firstName: trainer.firstName,
        lastName: trainer.lastName,
        email: trainer.email,
        note: 'Reinvited after a rejected verification submission.',
      });
      setInvitationUrl(response.data.data.invitationUrl);
      setInvitationTrainer(response.data.data.trainer);
      setInvitationEmailSent(response.data.data.emailSent);
      setInviteOpen(true);
      toast.success('New trainer invitation created. Copy the link or send it by email.');
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to create a new invitation.');
    } finally {
      setSaving(false);
    }
  };
  const emailInvitation = async () => {
    if (!invitationTrainer) return;
    setSaving(true);
    try {
      const response = await api.post(`/v1/trainer-onboarding/invitations/${invitationTrainer.id}/email`);
      setInvitationUrl(response.data.data.invitationUrl);
      setInvitationEmailSent(response.data.data.emailSent);
      if (response.data.data.emailSent) toast.success(`Invitation emailed to ${response.data.data.email}.`);
      else toast.error('The link was refreshed, but SMTP could not send the email. You can still copy the new link.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to email the invitation.');
    } finally { setSaving(false); }
  };
  const downloadPendingResume = async request => {
    try {
      const response = await api.get(`/v1/trainer-onboarding/profile-changes/${request.id}/resume`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = request.resumeOriginalName || 'proposed-resume.pdf'; anchor.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Unable to download the proposed resume.'); }
  };
  const submitChangeReview = async () => {
    setSaving(true);
    try {
      await api.patch(`/v1/trainer-onboarding/profile-changes/${changeReview.id}`, { decision, reason });
      toast.success('Trainer profile change decision saved.');
      setChangeReview(null); setReason(''); load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to review profile changes.');
    } finally { setSaving(false); }
  };

  if (loading) return <Loader />;
  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
        <div><h1 className="page-title">Trainer Verification</h1><p className="page-subtitle">Invite trainers and review submitted credentials</p></div>
        <button className="btn btn-primary" onClick={() => { setInviteOpen(true); setInvitationUrl(''); setInvitationTrainer(null); setInvitationEmailSent(false); }}><Plus size={16} /> Invite Trainer</button>
      </div>
      {items.length === 0 ? <div className="empty-state"><ShieldCheck size={38} /><div className="empty-title">No trainer invitations or submissions yet</div></div> : (
        <div className="table-wrap"><table><thead><tr><th>Trainer</th><th>Invitation / Submission</th><th>Experience</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{items.map(item => {
            const awaitingSubmission = item.trainerVerificationStatus === 'NOT_SUBMITTED';
            const invitationExpired = awaitingSubmission
              && item.trainerInvitationExpiresAt
              && new Date(item.trainerInvitationExpiresAt).getTime() <= Date.now();
            const statusLabel = awaitingSubmission
              ? invitationExpired ? 'INVITATION EXPIRED' : 'AWAITING SUBMISSION'
              : item.trainerVerificationStatus.replaceAll('_', ' ');
            return <tr key={item.id}>
            <td><strong>{item.firstName} {item.lastName}</strong><div style={{ color: 'var(--text-muted)', fontSize: '.78rem' }}>{item.email}<br />{item.phone}</div></td>
            <td>{awaitingSubmission
              ? <><span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '.75rem' }}>Link expires</span>{formatDateTime(item.trainerInvitationExpiresAt)}</>
              : formatDateTime(item.trainerProfile?.submittedAt)}</td>
            <td>{item.trainerProfile
              ? <>{item.trainerProfile.yearsExperience ?? '—'} years<div style={{ color: 'var(--text-muted)', maxWidth: 260 }}>{item.trainerProfile.expertise || 'No expertise supplied'}</div></>
              : <span style={{ color: 'var(--text-muted)' }}>Not submitted</span>}</td>
            <td><span className={`badge ${item.trainerVerificationStatus === 'VERIFIED' ? 'badge-approved' : item.trainerVerificationStatus === 'REJECTED' || invitationExpired ? 'badge-rejected' : 'badge-pending'}`}>{statusLabel}</span></td>
            <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {item.trainerProfile && <button className="btn btn-secondary btn-sm" onClick={() => downloadResume(item)}><Download size={14} /> Resume</button>}
              {awaitingSubmission && (
                <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => reinviteTrainer(item)}>
                  {saving ? <InlineLoader /> : 'Generate new link'}
                </button>
              )}
              {item.trainerVerificationStatus === 'PENDING_REVIEW' && <button className="btn btn-primary btn-sm" onClick={() => { setReview(item); setDecision('VERIFIED'); setReason(''); }}>Review</button>}
              {item.trainerVerificationStatus === 'CHANGES_REQUESTED' && <button className="btn btn-secondary btn-sm" onClick={() => createCorrectionLink(item)}>Correction link</button>}
              {item.trainerVerificationStatus === 'REJECTED' && (
                <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => reinviteTrainer(item)}>
                  {saving ? <InlineLoader /> : 'Invite again'}
                </button>
              )}</div></td>
          </tr>})}</tbody>
        </table></div>
      )}
      <section className="card" style={{ marginTop: 24 }}>
        <div className="section-header">
          <div><h2 className="section-title">Verified Profile Change Requests</h2><p style={{ color: 'var(--text-muted)', fontSize: '.8125rem', marginTop: 4 }}>Compare currently verified details with each trainer’s proposal.</p></div>
        </div>
        {profileChanges.length === 0 ? <div className="empty-state"><div className="empty-title">No trainer profile changes submitted</div></div> : (
          <div className="table-wrap"><table><thead><tr><th>Trainer</th><th>Submitted</th><th>Status</th><th>Summary</th><th>Action</th></tr></thead>
            <tbody>{profileChanges.map(request => <tr key={request.id}>
              <td><strong>{request.trainer.firstName} {request.trainer.lastName}</strong><div style={{ color: 'var(--text-muted)', fontSize: '.78rem' }}>{request.trainer.email}</div></td>
              <td>{formatDateTime(request.submittedAt)}</td>
              <td><span className={`badge ${request.status === 'REJECTED' ? 'badge-rejected' : 'badge-pending'}`}>{request.status.replaceAll('_', ' ')}</span></td>
              <td style={{ fontSize: '.8125rem' }}>{request.expertise || 'No expertise'} · {request.yearsExperience ?? '—'} years</td>
              <td><button className="btn btn-primary btn-sm" onClick={() => { setChangeReview(request); setDecision('APPROVED'); setReason(''); }}>{request.status === 'PENDING' ? 'Compare & Review' : 'View'}</button></td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>

      <Modal open={inviteOpen} onClose={() => !saving && setInviteOpen(false)} title="Invite a Trainer">
        {!invitationUrl ? <form className="auth-form" onSubmit={createInvitation}>
          <div className="form-grid"><div className="form-group"><label className="form-label">First name *</label><input className="form-input" value={invite.firstName} onChange={e => setInvite({ ...invite, firstName: e.target.value })} required /></div>
          <div className="form-group"><label className="form-label">Last name *</label><input className="form-input" value={invite.lastName} onChange={e => setInvite({ ...invite, lastName: e.target.value })} required /></div></div>
          <div className="form-group"><label className="form-label">Email *</label><input className="form-input" type="email" value={invite.email} onChange={e => setInvite({ ...invite, email: e.target.value })} required /></div>
          <div className="form-group"><label className="form-label">Internal note</label><textarea className="form-input" value={invite.note} onChange={e => setInvite({ ...invite, note: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={saving}>{saving ? <InlineLoader /> : 'Create secure invitation'}</button>
        </form> : <div><p>{invitationEmailSent ? 'The invitation has been emailed.' : 'The invitation has not been emailed.'} The secure link expires in 72 hours. Copy it for another platform or use the email button below.</p><div className="form-input" style={{ overflowWrap: 'anywhere', height: 'auto' }}>{invitationUrl}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => navigator.clipboard.writeText(invitationUrl).then(() => toast.success('Invitation link copied.'))}><Copy size={15} /> Copy link</button>
            {invitationTrainer && <button className="btn btn-secondary" disabled={saving} onClick={emailInvitation}>{saving ? <InlineLoader /> : <><Mail size={15} /> Email Notification</>}</button>}
          </div></div>}
      </Modal>
      <Modal open={!!review} onClose={() => !saving && setReview(null)} title="Review Trainer Verification">
        {review && <div className="auth-form"><p><strong>{review.firstName} {review.lastName}</strong><br />{review.email}</p>
          <div className="form-group"><label className="form-label">Decision</label><select className="form-input" value={decision} onChange={e => setDecision(e.target.value)}><option value="VERIFIED">Approve and verify</option><option value="CHANGES_REQUESTED">Request changes</option><option value="REJECTED">Reject</option></select></div>
          <div className="form-group"><label className="form-label">Reason {decision === 'VERIFIED' ? '(optional)' : '*'}</label><textarea className="form-input" value={reason} onChange={e => setReason(e.target.value)} /></div>
          <button className="btn btn-primary" disabled={saving || (decision !== 'VERIFIED' && !reason.trim())} onClick={submitReview}>{saving ? <InlineLoader /> : 'Save decision'}</button></div>}
      </Modal>
      <Modal open={!!changeReview} onClose={() => !saving && setChangeReview(null)} title="Compare Trainer Profile Changes" size="lg">
        {changeReview && <div className="auth-form">
          <p><strong>{changeReview.trainer.firstName} {changeReview.trainer.lastName}</strong><br />{changeReview.trainer.email}</p>
          <div className="table-wrap"><table><thead><tr><th>Field</th><th>Currently Verified</th><th>Proposed</th></tr></thead><tbody>
            {[
              ['First Name', changeReview.trainer.firstName, changeReview.firstName],
              ['Last Name', changeReview.trainer.lastName, changeReview.lastName],
              ['Phone', changeReview.trainer.phone, changeReview.phone],
              ['Expertise', changeReview.trainer.trainerProfile?.expertise, changeReview.expertise],
              ['Years Experience', changeReview.trainer.trainerProfile?.yearsExperience, changeReview.yearsExperience],
              ['Resume', changeReview.trainer.trainerProfile?.resumeOriginalName, changeReview.resumeOriginalName || 'Unchanged'],
            ].map(([field, current, proposed]) => <tr key={field}><td><strong>{field}</strong></td><td>{current ?? '—'}</td><td style={{ color: current === proposed || proposed === 'Unchanged' ? 'var(--text-secondary)' : 'var(--cyan)', fontWeight: 600 }}>{proposed ?? '—'}</td></tr>)}
          </tbody></table></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => downloadResume(changeReview.trainer)}><Download size={14} /> Current Resume</button>
            {changeReview.resumeOriginalName && <button className="btn btn-secondary btn-sm" onClick={() => downloadPendingResume(changeReview)}><Download size={14} /> Proposed Resume</button>}
          </div>
          {changeReview.status === 'PENDING' ? <>
            <div className="form-group"><label className="form-label">Decision</label><select className="form-input" value={decision} onChange={e => setDecision(e.target.value)}><option value="APPROVED">Approve changes</option><option value="CHANGES_REQUESTED">Request changes</option><option value="REJECTED">Reject</option></select></div>
            <div className="form-group"><label className="form-label">Reason {decision === 'APPROVED' ? '(optional)' : '*'}</label><textarea className="form-input" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></div>
            <button className="btn btn-primary" disabled={saving || (decision !== 'APPROVED' && !reason.trim())} onClick={submitChangeReview}>{saving ? <InlineLoader /> : 'Save Decision'}</button>
          </> : <p style={{ color: 'var(--text-muted)' }}>Administrator note: {changeReview.reviewReason || 'No note supplied.'}</p>}
        </div>}
      </Modal>
    </div>
  );
}
