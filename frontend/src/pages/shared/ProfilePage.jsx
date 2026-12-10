import { useEffect, useState } from 'react';
import { LockKeyhole, Building2, UserRound, Plus, Trash2, Download, FileText } from 'lucide-react';
import api from '../../api/axios';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import Modal from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import PasswordInput from '../../components/auth/PasswordInput';

const ProfileRow = ({ label, value }) => (
  <div style={{ padding: '11px 0', borderBottom: '1px solid var(--border)' }}>
    <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: 4 }}>{label}</div>
    <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{value || '—'}</div>
  </div>
);

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [certificateName, setCertificateName] = useState('');
  const [savingCertificateName, setSavingCertificateName] = useState(false);
  const [certificateTitle, setCertificateTitle] = useState('');
  const [certificateCustomTitle, setCertificateCustomTitle] = useState('');
  const [savingCertificateTitle, setSavingCertificateTitle] = useState(false);
  const [members, setMembers] = useState([]);
  const [memberForm, setMemberForm] = useState({
    fullName: '',
    certificateDisplayName: '',
    certificateTitle: '',
    certificateCustomTitle: '',
    email: '',
  });
  const [savingMember, setSavingMember] = useState(false);
  const [deleteMember, setDeleteMember] = useState(null);
  const [memberTitleEdit, setMemberTitleEdit] = useState(null);
  const [memberTitleForm, setMemberTitleForm] = useState({ certificateTitle: '', certificateCustomTitle: '' });
  const [editOpen, setEditOpen] = useState(false);
  const [profileForm, setProfileForm] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [trainerEditOpen, setTrainerEditOpen] = useState(false);
  const [trainerChange, setTrainerChange] = useState(null);
  const [trainerForm, setTrainerForm] = useState(null);
  const [trainerResume, setTrainerResume] = useState(null);
  const [trainerSaving, setTrainerSaving] = useState(false);
  const [trainerNameOpen, setTrainerNameOpen] = useState(false);
  const [trainerNameForm, setTrainerNameForm] = useState({ firstName: '', lastName: '' });
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityForm, setSecurityForm] = useState({ currentPassword: '', newPassword: '' });
  const toast = useToast();
  const { user, login, logout } = useAuth();

  useEffect(() => {
    api.get('/v1/users/me/profile')
      .then(async response => {
        setProfile(response.data.data);
        setCertificateTitle(response.data.data.certificateTitle || '');
        setCertificateCustomTitle(response.data.data.certificateCustomTitle || '');
        setTrainerNameForm({ firstName: response.data.data.firstName || '', lastName: response.data.data.lastName || '' });
        if (response.data.data.role === 'TRAINER') {
          const changeResponse = await api.get('/v1/trainer-onboarding/me/profile-change');
          const change = changeResponse.data.data;
          setTrainerChange(change);
          const source = change || response.data.data;
          setTrainerForm({
            firstName: source.firstName || response.data.data.firstName || '',
            lastName: source.lastName || response.data.data.lastName || '',
            phone: source.phone || response.data.data.phone || '',
            expertise: source.expertise ?? response.data.data.trainerProfile?.expertise ?? '',
            yearsExperience: source.yearsExperience ?? response.data.data.trainerProfile?.yearsExperience ?? '',
          });
        }
        setProfileForm({
          accountType: response.data.data.accountType,
          firstName: response.data.data.firstName || '',
          lastName: response.data.data.lastName || '',
          organizationName: response.data.data.organizationName || '',
          phone: response.data.data.phone || '',
          addressLine: response.data.data.addressLine || '',
          city: response.data.data.city || '',
          state: response.data.data.state || '',
          addressCountry: response.data.data.addressCountry || '',
          postalCode: response.data.data.postalCode || '',
        });
        if (response.data.data.accountType === 'ORGANISATION') {
          const membersResponse = await api.get('/v1/users/me/organization-members');
          setMembers(membersResponse.data.data);
        }
      })
      .catch(error => toast.error(error.response?.data?.message || 'Unable to load profile.'))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <Loader />;
  if (!profile) return <div className="empty-state"><div className="empty-title">Profile unavailable</div></div>;

  const changePassword = async () => {
    setSecurityBusy(true);
    try {
      await api.post('/v1/auth/password/change', securityForm);
      logout({ remote: false });
      sessionStorage.setItem('iqas_auth_notice', 'Password changed. Sign in again with your new password.');
      window.location.assign('/login');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to change password.');
    } finally { setSecurityBusy(false); }
  };

  const saveCertificateName = async () => {
    if (!certificateName.trim()) {
      toast.error('Certificate Display Name is required.');
      return;
    }
    setSavingCertificateName(true);
    try {
      const response = await api.patch('/v1/users/me/certificate-display-name', {
        certificateDisplayName: certificateName.trim(),
      });
      setProfile(previous => ({
        ...previous,
        certificateDisplayName: response.data.data.certificateDisplayName,
      }));
      toast.success('Certificate Display Name saved and locked.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to save certificate name.');
    } finally {
      setSavingCertificateName(false);
    }
  };

  const saveCertificateTitle = async () => {
    setSavingCertificateTitle(true);
    try {
      const response = await api.patch('/v1/users/me/certificate-title', { certificateTitle, certificateCustomTitle });
      setProfile(previous => ({ ...previous, ...response.data.data }));
      toast.success('Certificate title updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update certificate title.');
    } finally { setSavingCertificateTitle(false); }
  };

  const saveTrainerName = async event => {
    event.preventDefault();
    setTrainerSaving(true);
    try {
      const response = await api.patch('/v1/users/me/trainer-name', trainerNameForm);
      setProfile(previous => ({ ...previous, ...response.data.data }));
      setTrainerForm(previous => ({ ...previous, ...response.data.data }));
      login({ ...user, ...response.data.data });
      setTrainerNameOpen(false);
      toast.success('Name updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update name.');
    } finally { setTrainerSaving(false); }
  };

  const addMember = async () => {
    if (!memberForm.fullName.trim()) {
      toast.error('Member name is required.');
      return;
    }
    setSavingMember(true);
    try {
      const response = await api.post('/v1/users/me/organization-members', {
        fullName: memberForm.fullName.trim(),
        certificateDisplayName: memberForm.certificateDisplayName.trim(),
        certificateTitle: memberForm.certificateTitle,
        certificateCustomTitle: memberForm.certificateCustomTitle,
        email: memberForm.email.trim() || null,
      });
      setMembers(previous => [...previous, response.data.data].sort((a, b) => a.fullName.localeCompare(b.fullName)));
      setMemberForm({ fullName: '', certificateDisplayName: '', certificateTitle: '', certificateCustomTitle: '', email: '' });
      toast.success('Organisation member added.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to add member.');
    } finally {
      setSavingMember(false);
    }
  };

  const confirmRemoveMember = async () => {
    try {
      await api.delete(`/v1/users/me/organization-members/${deleteMember.id}`);
      setMembers(previous => previous.filter(member => member.id !== deleteMember.id));
      setDeleteMember(null);
      toast.success('Organisation member removed.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to remove member.');
    }
  };

  const saveMemberTitle = async () => {
    setSavingMember(true);
    try {
      const response = await api.patch(`/v1/users/me/organization-members/${memberTitleEdit.id}/certificate-title`, memberTitleForm);
      setMembers(previous => previous.map(member => member.id === memberTitleEdit.id ? response.data.data : member));
      setMemberTitleEdit(null);
      toast.success('Member certificate title updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update member title.');
    } finally { setSavingMember(false); }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const response = await api.patch('/v1/users/me/profile', profileForm);
      setProfile(previous => ({ ...previous, ...response.data.data }));
      login({ ...user, ...response.data.data });
      setEditOpen(false);
      toast.success('Profile updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const downloadTrainerResume = async () => {
    try {
      const response = await api.get('/v1/trainer-onboarding/me/resume', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = profile.trainerProfile?.resumeOriginalName || 'trainer-resume.pdf';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Unable to download this resume.'); }
  };

  const submitTrainerChange = async event => {
    event.preventDefault();
    setTrainerSaving(true);
    try {
      const body = new FormData();
      Object.entries(trainerForm).forEach(([key, value]) => body.append(key, value));
      if (trainerResume) body.append('resume', trainerResume);
      const response = await api.post('/v1/trainer-onboarding/me/profile-change', body);
      setTrainerChange(response.data.data);
      setTrainerResume(null);
      setTrainerEditOpen(false);
      toast.success('Changes submitted for administrator verification.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to submit profile changes.');
    } finally { setTrainerSaving(false); }
  };

  const withdrawTrainerChange = async () => {
    setTrainerSaving(true);
    try {
      await api.delete('/v1/trainer-onboarding/me/profile-change');
      setTrainerChange(null);
      setTrainerForm({
        firstName: profile.firstName || '', lastName: profile.lastName || '', phone: profile.phone || '',
        expertise: profile.trainerProfile?.expertise || '',
        yearsExperience: profile.trainerProfile?.yearsExperience ?? '',
      });
      toast.success('Profile change request withdrawn.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to withdraw profile changes.');
    } finally { setTrainerSaving(false); }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Profile</h1>
          <p className="page-subtitle">Identity, account and certificate information</p>
        </div>
        {profile.role !== 'TRAINER' && <button className="btn btn-secondary" onClick={() => setEditOpen(true)}>Edit Profile</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
        <section className="card">
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserRound size={18} /> Personal Information
          </h2>
          <ProfileRow label="Full Name" value={`${profile.firstName} ${profile.lastName}`} />
          <ProfileRow label="Email" value={profile.email} />
          <ProfileRow label="Phone" value={profile.phone} />
          {profile.role === 'TRAINER' && <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={() => setTrainerNameOpen(true)}>Edit Name</button>}
        </section>

        <section className="card">
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} /> Account
          </h2>
          <ProfileRow label="Account Type" value={profile.accountType === 'ORGANISATION' ? 'Organisation' : 'Individual'} />
          <ProfileRow label="Address" value={profile.addressLine} />
          <ProfileRow label="City" value={profile.city} />
          <ProfileRow label="State" value={profile.state} />
          <ProfileRow label="Country" value={profile.addressCountry} />
          <ProfileRow label="Postal Code" value={profile.postalCode} />
        </section>

        {profile.role === 'USER' && profile.accountType === 'INDIVIDUAL' && <section className="card">
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LockKeyhole size={18} /> Certificate Identity
          </h2>
          {profile.certificateDisplayName ? (
            <>
              <ProfileRow label="Certificate Display Name" value={profile.certificateDisplayName} />
              <div className="form-group" style={{ marginTop: 14 }}>
                <label className="form-label">Title on Certificate</label>
                <select className="form-input" value={certificateTitle} onChange={event => setCertificateTitle(event.target.value)}>
                  <option value="">None</option>
                  <option value="Mr.">Mr.</option><option value="Ms.">Ms.</option><option value="Mrs.">Mrs.</option>
                  <option value="Dr.">Dr.</option><option value="Prof.">Prof.</option><option value="Other">Other</option>
                </select>
              </div>
              {certificateTitle === 'Other' && <div className="form-group" style={{ marginTop: 10 }}>
                <label className="form-label">Other Title</label>
                <input className="form-input" maxLength={40} value={certificateCustomTitle} onChange={event => setCertificateCustomTitle(event.target.value)} placeholder="e.g. Adv., Capt., Er." />
              </div>}
              <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} disabled={savingCertificateTitle || (certificateTitle === 'Other' && !certificateCustomTitle.trim())} onClick={saveCertificateTitle}>
                {savingCertificateTitle ? <InlineLoader /> : 'Save Certificate Title'}
              </button>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', lineHeight: 1.6, marginTop: 14 }}>
                This name is locked. Contact a Super Admin if it requires correction.
              </p>
            </>
          ) : (
            <div style={{ marginTop: 16 }}>
              <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)', color: 'var(--amber)', fontSize: '0.8125rem', lineHeight: 1.6, marginBottom: 14 }}>
                Set this before requesting a certificate. You can submit it only once.
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="profile-certificate-name">
                  Certificate Display Name <span style={{ color: 'var(--rose)' }}>*</span>
                </label>
                <input id="profile-certificate-name" className="form-input" maxLength={120}
                  placeholder="Name exactly as it should appear on certificates"
                  value={certificateName} onChange={event => setCertificateName(event.target.value)} />
              </div>
              <button className="btn btn-primary" style={{ marginTop: 12 }}
                disabled={savingCertificateName || !certificateName.trim()}
                onClick={saveCertificateName}>
                {savingCertificateName ? <InlineLoader /> : 'Save and Lock Certificate Name'}
              </button>
            </div>
          )}
        </section>}
      </div>

      {profile.role === 'TRAINER' && (
        <section className="card" style={{ marginTop: 18 }}>
          <div className="section-header">
            <div>
              <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} /> Verified Trainer Profile
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '.8125rem', marginTop: 4 }}>
                These details stay active until an administrator approves a submitted change.
              </p>
            </div>
            {(!trainerChange || trainerChange.status !== 'PENDING') && (
              <button className="btn btn-primary" onClick={() => setTrainerEditOpen(true)}>Propose Changes</button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16 }}>
            <ProfileRow label="Expertise" value={profile.trainerProfile?.expertise} />
            <ProfileRow label="Years of Experience" value={profile.trainerProfile?.yearsExperience?.toString()} />
            <ProfileRow label="Verification Submitted" value={profile.trainerProfile?.submittedAt ? new Date(profile.trainerProfile.submittedAt).toLocaleString() : null} />
            <div style={{ padding: '11px 0' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '.75rem', marginBottom: 8 }}>Verified Resume</div>
              <button className="btn btn-secondary btn-sm" onClick={downloadTrainerResume}>
                <Download size={14} /> {profile.trainerProfile?.resumeOriginalName || 'Download resume'}
              </button>
            </div>
          </div>
          {trainerChange && (
            <div style={{ marginTop: 16, padding: 14, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
              <strong>Proposed changes: {trainerChange.status.replaceAll('_', ' ')}</strong>
              <p style={{ color: 'var(--text-muted)', fontSize: '.8125rem', margin: '6px 0 12px' }}>
                Submitted {new Date(trainerChange.submittedAt).toLocaleString()}
                {trainerChange.reviewReason ? ` · Administrator note: ${trainerChange.reviewReason}` : ''}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {trainerChange.resumeOriginalName && <span style={{ fontSize: '.8125rem' }}>Replacement resume: {trainerChange.resumeOriginalName}</span>}
                {trainerChange.status === 'PENDING' ? (
                  <button className="btn btn-danger btn-sm" disabled={trainerSaving} onClick={withdrawTrainerChange}>Withdraw Request</button>
                ) : (
                  <>
                    <button className="btn btn-primary btn-sm" onClick={() => setTrainerEditOpen(true)}>Revise and Resubmit</button>
                    <button className="btn btn-secondary btn-sm" disabled={trainerSaving} onClick={withdrawTrainerChange}>Discard Request</button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="card" style={{ marginTop: 18 }}>
        <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <LockKeyhole size={18} /> Sign-in Security
        </h2>
        {profile.totpRequired && <>
          <p style={{ color: 'var(--text-muted)', fontSize: '.875rem' }}>
            Authenticator verification: <strong>{profile.totpEnabled ? 'Enabled' : 'Enrollment required at next login'}</strong>
          </p>
        </>}
        {user.role === 'USER' ? <p>Sign in with a one-time code sent to your registered email. No password is needed.</p> : <><h3 style={{ marginTop: 24 }}>Change password</h3>
        <div className="form-grid" style={{ alignItems: 'end' }}>
          <div className="form-group"><label className="form-label">Current password</label><PasswordInput className="form-input" autoComplete="current-password" value={securityForm.currentPassword} onChange={e => setSecurityForm(p => ({ ...p, currentPassword: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label" htmlFor="profile-new-password">New password</label><PasswordInput id="profile-new-password" className="form-input" minLength="12" autoComplete="new-password" value={securityForm.newPassword} onChange={e => setSecurityForm(p => ({ ...p, newPassword: e.target.value }))} /></div>
          <button className="btn btn-primary" disabled={securityBusy || !securityForm.currentPassword || securityForm.newPassword.length < 12} onClick={changePassword}>Change password</button>
        </div></>}
      </section>

      {profile.accountType === 'ORGANISATION' && (
        <section className="card" style={{ marginTop: 18 }}>
          <div className="section-header">
            <div>
              <h2 className="section-title">Organisation Members</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: 4 }}>
                Add the people your organisation may register for training.
              </p>
            </div>
          </div>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="member-full-name">Member Full Name *</label>
              <input id="member-full-name" className="form-input" maxLength={160}
                value={memberForm.fullName}
                onChange={event => setMemberForm(previous => ({ ...previous, fullName: event.target.value }))} />
            </div>
            <div className="form-group">
                <label className="form-label" htmlFor="member-certificate-name">Certificate Display Name (defaults to full name)</label>
              <input id="member-certificate-name" className="form-input" maxLength={120}
                value={memberForm.certificateDisplayName}
                onChange={event => setMemberForm(previous => ({ ...previous, certificateDisplayName: event.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="member-email">Email (optional)</label>
              <input id="member-email" className="form-input" type="email" maxLength={254}
                value={memberForm.email}
                onChange={event => setMemberForm(previous => ({ ...previous, email: event.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Certificate Title</label>
              <select className="form-input" value={memberForm.certificateTitle} onChange={event => setMemberForm(previous => ({ ...previous, certificateTitle: event.target.value }))}>
                <option value="">None</option><option value="Mr.">Mr.</option><option value="Ms.">Ms.</option>
                <option value="Mrs.">Mrs.</option><option value="Dr.">Dr.</option><option value="Prof.">Prof.</option><option value="Other">Other</option>
              </select>
            </div>
            {memberForm.certificateTitle === 'Other' && <div className="form-group">
              <label className="form-label">Other Title</label>
              <input className="form-input" maxLength={40} value={memberForm.certificateCustomTitle} onChange={event => setMemberForm(previous => ({ ...previous, certificateCustomTitle: event.target.value }))} />
            </div>}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 18 }}>
            <button className="btn btn-primary" disabled={savingMember} onClick={addMember}>
              {savingMember ? <InlineLoader /> : <><Plus size={15} /> Add Member</>}
            </button>
          </div>
          {members.length === 0 ? (
            <div className="empty-state"><div className="empty-title">No organisation members yet</div></div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Member</th><th>Email</th><th>Certificate Display Name</th><th>Action</th></tr></thead>
                <tbody>
                  {members.map(member => (
                    <tr key={member.id}>
                      <td style={{ fontWeight: 600 }}>{member.fullName}</td>
                      <td>{member.email || '—'}</td>
                      <td>{[member.certificateTitle === 'Other' ? member.certificateCustomTitle : member.certificateTitle, member.certificateDisplayName].filter(Boolean).join(' ')}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => {
                          setMemberTitleEdit(member);
                          setMemberTitleForm({ certificateTitle: member.certificateTitle || '', certificateCustomTitle: member.certificateCustomTitle || '' });
                        }}>Edit Title</button>
                        <button className="btn-icon" style={{ color: 'var(--rose)' }}
                          aria-label={`Remove ${member.fullName}`} onClick={() => setDeleteMember(member)}>
                          <Trash2 size={15} />
                        </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <Modal open={!!deleteMember} onClose={() => setDeleteMember(null)} title="Remove Organisation Member">
        <p style={{ color: 'var(--text-secondary)', marginBottom: 18 }}>
          Remove <strong>{deleteMember?.fullName}</strong>? Historical training registrations will be preserved.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn btn-secondary" onClick={() => setDeleteMember(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={confirmRemoveMember}>Remove Member</button>
        </div>
      </Modal>

      <Modal open={!!memberTitleEdit} onClose={() => !savingMember && setMemberTitleEdit(null)} title="Edit Certificate Title">
        <div className="form-group">
          <label className="form-label">Title for {memberTitleEdit?.fullName}</label>
          <select className="form-input" value={memberTitleForm.certificateTitle} onChange={event => setMemberTitleForm(previous => ({ ...previous, certificateTitle: event.target.value }))}>
            <option value="">None</option><option value="Mr.">Mr.</option><option value="Ms.">Ms.</option>
            <option value="Mrs.">Mrs.</option><option value="Dr.">Dr.</option><option value="Prof.">Prof.</option><option value="Other">Other</option>
          </select>
        </div>
        {memberTitleForm.certificateTitle === 'Other' && <div className="form-group" style={{ marginTop: 12 }}>
          <label className="form-label">Other Title</label>
          <input className="form-input" maxLength={40} value={memberTitleForm.certificateCustomTitle} onChange={event => setMemberTitleForm(previous => ({ ...previous, certificateCustomTitle: event.target.value }))} />
        </div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn btn-primary" disabled={savingMember || (memberTitleForm.certificateTitle === 'Other' && !memberTitleForm.certificateCustomTitle.trim())} onClick={saveMemberTitle}>
            {savingMember ? <InlineLoader /> : 'Save Title'}
          </button>
        </div>
      </Modal>

      <Modal open={trainerNameOpen} onClose={() => !trainerSaving && setTrainerNameOpen(false)} title="Edit Trainer Name">
        <form onSubmit={saveTrainerName}>
          <p style={{ color: 'var(--text-muted)', fontSize: '.8125rem' }}>Name changes are saved immediately and do not require administrator verification.</p>
          <div className="form-grid" style={{ marginTop: 14 }}>
            <div className="form-group"><label className="form-label">First Name *</label><input className="form-input" required maxLength={80} value={trainerNameForm.firstName} onChange={event => setTrainerNameForm(previous => ({ ...previous, firstName: event.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Last Name *</label><input className="form-input" required maxLength={80} value={trainerNameForm.lastName} onChange={event => setTrainerNameForm(previous => ({ ...previous, lastName: event.target.value }))} /></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
            <button className="btn btn-primary" disabled={trainerSaving}>{trainerSaving ? <InlineLoader /> : 'Save Name'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={trainerEditOpen} onClose={() => !trainerSaving && setTrainerEditOpen(false)} title="Submit Trainer Profile Changes" size="lg">
        {trainerForm && (
          <form onSubmit={submitTrainerChange}>
            <p style={{ color: 'var(--text-muted)', fontSize: '.8125rem', lineHeight: 1.6 }}>
              Nothing is saved until you submit this form. Your currently verified profile remains visible until an administrator approves these changes.
            </p>
            <div className="form-group" style={{ marginTop: 12 }}><label className="form-label">Email (locked)</label><input className="form-input" value={profile.email} disabled /></div>
            <div className="form-group" style={{ marginTop: 12 }}><label className="form-label">Phone *</label><input className="form-input" required type="tel" value={trainerForm.phone} onChange={e => setTrainerForm(p => ({ ...p, phone: e.target.value }))} /></div>
            <div className="form-group" style={{ marginTop: 12 }}><label className="form-label">Expertise</label><textarea className="form-input" maxLength={1000} value={trainerForm.expertise} onChange={e => { const value = e.target.value; if (value.trim().split(/\s+/).filter(Boolean).length <= 50) setTrainerForm(p => ({ ...p, expertise: value })); }} /><small style={{ color: 'var(--text-muted)' }}>{trainerForm.expertise.trim().split(/\s+/).filter(Boolean).length}/50 words</small></div>
            <div className="form-group" style={{ marginTop: 12 }}><label className="form-label">Years of Experience</label><input className="form-input" type="number" min="0" max="80" value={trainerForm.yearsExperience} onChange={e => setTrainerForm(p => ({ ...p, yearsExperience: e.target.value }))} /></div>
            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Replacement Resume (PDF, optional)</label>
              <input className="form-input" type="file" accept="application/pdf,.pdf" onChange={e => setTrainerResume(e.target.files?.[0] || null)} />
              <span style={{ color: 'var(--text-muted)', fontSize: '.75rem' }}>Leave empty to keep the currently verified resume.</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn btn-secondary" disabled={trainerSaving} onClick={() => setTrainerEditOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={trainerSaving}>{trainerSaving ? <InlineLoader /> : 'Submit for Admin Verification'}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={editOpen} onClose={() => !savingProfile && setEditOpen(false)} title="Edit Profile" size="lg">
        {profileForm && (
          <div>
            <div className="form-group">
              <label className="form-label">Account Type (locked)</label>
              <input
                className="form-input"
                value={profileForm.accountType === 'ORGANISATION' ? 'Organisation' : 'Individual'}
                disabled
              />
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                Account Type is fixed after registration.
              </span>
            </div>
            {profileForm.accountType === 'ORGANISATION' ? (
              <div className="form-group" style={{ marginTop: 12 }}>
                <label className="form-label">Organisation Name *</label>
                <input className="form-input" value={profileForm.organizationName}
                  onChange={event => setProfileForm(previous => ({ ...previous, organizationName: event.target.value }))} />
              </div>
            ) : (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <div className="form-group">
                  <label className="form-label">First Name *</label>
                  <input className="form-input" value={profileForm.firstName}
                    onChange={event => setProfileForm(previous => ({ ...previous, firstName: event.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Last Name *</label>
                  <input className="form-input" value={profileForm.lastName}
                    onChange={event => setProfileForm(previous => ({ ...previous, lastName: event.target.value }))} />
                </div>
              </div>
            )}
            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Email (locked)</label>
              <input className="form-input" value={profile.email} disabled />
            </div>
            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Phone *</label>
              <input className="form-input" type="tel" value={profileForm.phone}
                placeholder="+919876543210"
                onChange={event => setProfileForm(previous => ({ ...previous, phone: event.target.value }))} />
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Use international format with country code.</span>
            </div>
            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Address (optional)</label>
              <textarea className="form-input" value={profileForm.addressLine}
                onChange={event => setProfileForm(previous => ({ ...previous, addressLine: event.target.value }))} />
            </div>
            <div className="form-grid" style={{ marginTop: 12 }}>
              {[
                ['city', 'City (optional)'],
                ['state', 'State *'],
                ['addressCountry', 'Country *'],
                ['postalCode', 'Postal Code (optional)'],
              ].map(([name, label]) => (
                <div className="form-group" key={name}>
                  <label className="form-label">{label}</label>
                  <input className="form-input" value={profileForm[name]}
                    onChange={event => setProfileForm(previous => ({ ...previous, [name]: event.target.value }))} />
                </div>
              ))}
            </div>
            <div style={{ padding: 10, marginTop: 12, color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
              Certificate Display Name is locked and cannot be edited here.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button className="btn btn-secondary" disabled={savingProfile} onClick={() => setEditOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={savingProfile} onClick={saveProfile}>
                {savingProfile ? <InlineLoader /> : 'Save Profile'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
