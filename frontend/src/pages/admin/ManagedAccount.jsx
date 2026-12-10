import { createContext, useContext, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getCountries } from 'libphonenumber-js/max';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import './ManagedAccount.css';

const base = '/v1/managed-accounts';
const ActionContext = createContext(null);
function ActionForm({ action, title, children, button = 'Save' }) {
  const { perform, busy } = useContext(ActionContext);
  return <section className="managed-panel"><h2>{title}</h2><form onSubmit={event => perform(event, action)}><fieldset disabled={busy} className="managed-form">{children}<div className="managed-wide"><button className="btn btn-primary">{busy ? 'Please wait…' : button}</button></div></fieldset></form></section>;
}
const types = {
  TESTING_CALIBRATION: 'Testing & Calibration — ISO/IEC 17025',
  MEDICAL_TESTING: 'Medical Testing — ISO 15189',
  PROFICIENCY_TESTING_PROVIDER: 'Proficiency Testing Provider — ISO/IEC 17043',
  REFERENCE_MATERIAL_PRODUCER: 'Reference Material Producers — ISO 17034',
  INSPECTION_BODY: 'Inspection Bodies — ISO/IEC 17020',
};
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const Field = ({ name, label, value, type = 'text', required = true, ...rest }) => <label className="managed-field"><span>{label}</span><input className="form-input" name={name} type={type} defaultValue={value || ''} required={required} {...rest} /></label>;
const Select = ({ name, label, children, ...props }) => <label className="managed-field"><span>{label}</span><select className="form-input" name={name} aria-label={label} required {...props}>{children}</select></label>;
function ContactFields({ profile = {}, creation = false }) {
  const [kind, setKind] = useState(profile.accountType || 'INDIVIDUAL');
  return <>
    {creation ? <Select name="accountType" label="Account type" value={kind} onChange={event => setKind(event.target.value)}><option value="INDIVIDUAL">Individual</option><option value="ORGANISATION">Organisation</option></Select> : <input type="hidden" name="accountType" value={kind} />}
    {kind === 'ORGANISATION' ? <Field name="organizationName" label="Organisation name" value={profile.organizationName} /> : <><Field name="firstName" label="First name" value={profile.firstName} /><Field name="lastName" label="Last name" value={profile.lastName} /></>}
    {creation && <Field name="email" label="Owner / organisation email" type="email" />}
    <Select name="country" label="Phone country" defaultValue="IN">{getCountries().map(country => <option key={country} value={country}>{regionNames.of(country)}</option>)}</Select>
    <Field name="phone" label="Phone (include country code)" type="tel" value={profile.phone} />
    <Field name="addressLine" label="Address" value={profile.addressLine} />
    <Field name="city" label="City" value={profile.city} /><Field name="state" label="State" value={profile.state} />
    <Field name="addressCountry" label="Address country" value={profile.addressCountry || 'India'} /><Field name="postalCode" label="Postal code" value={profile.postalCode} />
  </>;
}
function ConsentFields() {
  return <><Field name="managementContact" label="Primary contact: name and phone" maxLength={300} />
    <Field name="managementReason" label="Why does this account need admin management?" minLength={10} maxLength={1000} />
    <Field name="managementConsent" label="Authorisation record: who agreed, when and how" minLength={10} maxLength={1000} />
    <Field name="code" label="Your authenticator code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" />
    <label className="managed-check"><input type="checkbox" required /> I have permission from this person or organisation to manage their account.</label></>;
}
function PaymentFields({ programme = false }) {
  return <><Select name="paymentMethod" label="Payment method"><option value="UPI">UPI / QR</option><option value="NET_BANKING">Bank transfer</option></Select>
    <Select name="currency" label="Currency"><option value="INR">INR</option><option value="USD">USD</option></Select>
    <Field name="transactionId" label="Transaction reference" maxLength={150} /><Field name="gstNumber" label="GST number (optional)" required={false} />
    <Field name="screenshot" label="Payment proof (maximum 5 MB)" type="file" accept={programme ? '.pdf,.jpg,.jpeg,.png,.webp' : '.jpg,.jpeg,.png,.webp'} />
    <p className="managed-wide field-hint">Upload the actual proof received. This does not approve payment; another administrator must review it.</p></>;
}
function ProgrammeFields({ profile, account }) {
  const source = account || profile;
  return <><Field name="firstName" label="First name" value={source.firstName} /><Field name="lastName" label="Last name" value={source.lastName} />
    <Field name="phone" label="Phone" value={source.phone} /><Field name="address" label="Address" value={source.address || source.addressLine} />
    <Field name="city" label="City" value={source.city} /><Field name="state" label="State" value={source.state} /><Field name="country" label="Country" value={source.country || source.addressCountry} /><Field name="postalCode" label="Postal code" value={source.postalCode} />
    <Field name="dateOfBirth" label="Date of birth" type="date" value={source.dateOfBirth?.slice(0, 10)} />
    {account ? <Field name="certificateName" label="Certificate name (requires review)" value={account.certificateName} /> : <Select name="pathway" label="Programme"><option value="ASSESSOR_TRAINING">Assessor Training</option><option value="INDUCTION">Induction</option></Select>}
    <fieldset className="managed-wide"><legend>Application types</legend>{Object.entries(types).map(([key, label]) => <label className="managed-check" key={key}><input type="checkbox" name="applicationTypes" value={key} defaultChecked={account?.applicationTypes?.includes(key)} />{label}</label>)}</fieldset></>;
}

export default function ManagedAccount() {
  const { id } = useParams();
  const creating = !id;
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [conversion, setConversion] = useState(null);
  const [grant, setGrant] = useState(null);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('registrations');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [courseId, setCourseId] = useState('');
  const [registrationMode, setRegistrationMode] = useState('register-payment');
  useEffect(() => {
    let cancelled = false;
    setData(null); setGrant(null); setProfile(null); setConversion(null);
    if (id) api.get(`${base}/${id}/conversion`).then(res => { if (!cancelled) setConversion(res.data.data); }).catch(() => {});
    if (id) api.get(`/v1/users/${id}`).then(res => { if (!cancelled) setProfile(res.data.data); }).catch(() => { if (!cancelled) setError('Unable to load this account.'); });
    return () => { cancelled = true; };
  }, [id]);
  useEffect(() => {
    if (!grant) return;
    const timer = setTimeout(() => { setGrant(null); setData(null); setNotice('Management access expired. Unlock again to continue.'); }, Math.max(0, new Date(grant.expiresAt).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [grant]);
  const headers = value => ({ headers: { 'x-managed-access': value?.id || grant?.id } });
  const load = async value => {
    const response = await api.get(`${base}/${id}`, headers(value));
    setData(response.data.data); setProfile(response.data.data.profile);
  };
  const perform = async (event, action) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const form = event.currentTarget;
    const fields = new FormData(form);
    const json = Object.fromEntries(fields);
    try {
      if (action === 'create' || action === 'convert') {
        const result = await api.post(action === 'create' ? base : `${base}/${id}/convert`, json);
        if (action === 'create') navigate(`/dashboard/admin/managed-accounts/${result.data.data.id}`);
        else { setConversion((await api.get(`${base}/${id}/conversion`)).data.data); setNotice('Request saved. A different Super Admin must approve it within 24 hours. Customer access has not changed.'); }
      } else if (action === 'approve-conversion') {
        const response = await api.post(`${base}/${id}/conversion/approve`, { ...json, requestId: conversion.id });
        setProfile(current => ({ ...current, managementMode: 'ADMIN_MANAGED', managedById: response.data.data.managedById })); setConversion(null); setNotice('Independent approval recorded. Account is now managed; unlock to continue.');
      } else if (action === 'start') {
        const response = await api.post(`${base}/${id}/start`, json);
        setGrant(response.data.data); await load(response.data.data);
      } else {
        fields.set('memberIds', JSON.stringify(fields.getAll('memberIds').map(Number)));
        fields.set('expertiseAreas', JSON.stringify(fields.getAll('expertiseAreas')));
        let body = fields;
        if (['programme-account', 'programme-profile'].includes(action)) body = { ...json, applicationTypes: fields.getAll('applicationTypes') };
        const response = await api.post(`${base}/${id}/actions/${action}`, body, headers());
        if (['end', 'reassign'].includes(action)) { setGrant(null); setData(null); }
        else await load();
        setNotice(response.data.data?.message || 'Saved successfully.');
        if (['member', 'payment', 'programme-payment'].includes(action)) form.reset();
      }
    } catch (err) { setError(err.response?.data?.message || 'Unable to complete this action. Check the records before trying again.'); }
    finally { setBusy(false); }
  };
  const selectedCourse = data?.courses.find(course => String(course.id) === courseId);
  return <ActionContext.Provider value={{ perform, busy }}><div className="managed-workspace">
    <Link to="/dashboard/admin/people">← People & Accounts</Link>
    <div className="page-header"><h1 className="page-title">{creating ? 'Create managed account' : `Manage ${profile?.organizationName || (profile ? `${profile.firstName} ${profile.lastName}` : 'account')}`}</h1><p className="page-subtitle">Admin-assisted service. Every action is recorded under your staff identity.</p></div>
    {error && <p role="alert" className="login-inline-error">{error}</p>}{notice && <p role="status" className="managed-banner">{notice}</p>}
    {creating ? <ActionForm action="create" title="Account and authorisation" button="Create managed account"><ContactFields creation /><ConsentFields /></ActionForm>
      : !profile ? <p>Loading account…</p>
      : profile.managementMode !== 'ADMIN_MANAGED' ? <>
        {conversion && new Date(conversion.expiresAt) > new Date() ? <section className="managed-panel"><h2>Independent approval required</h2><p>Customer access remains unchanged until a different Super Admin approves this request.</p><p>Contact: {conversion.contact}</p><p>Reason: {conversion.reason}</p><p>Authorisation record: {conversion.consent}</p><p>Expires: {new Date(conversion.expiresAt).toLocaleString()}</p>
          {user.role === 'SUPER_ADMIN' && user.id !== conversion.requestedById && <ActionForm action="approve-conversion" title="Verify the owner's authorisation independently" button="Approve conversion"><Field name="evidence" label="How did you independently verify the owner's authorisation?" minLength={20} maxLength={1000} /><Field name="code" label="Your authenticator code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} /></ActionForm>}
        </section> : <ActionForm action="convert" title="Request admin management" button="Request independent approval"><p className="managed-wide">{profile.email} — a different Super Admin must verify the owner's authorisation before this account changes. Existing sessions stay active until then.</p><ConsentFields /></ActionForm>}
      </>
      : !grant || !data ? <ActionForm action="start" title="Unlock management workspace" button="Unlock for 15 minutes"><p className="managed-wide">{profile.email}. Only the assigned administrator or a Super Admin can continue.</p><Field name="code" label="Your authenticator code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} /></ActionForm>
      : <>
        <div className="managed-banner"><strong>Managing {profile.email}</strong><span>Signed in as {user.firstName}. Access ends at {new Date(grant.expiresAt).toLocaleTimeString()}.</span><form onSubmit={event => perform(event, 'end')}><button disabled={busy} className="btn btn-secondary">End management</button></form></div>
        <nav className="managed-tabs" aria-label="Managed account sections">{[['registrations', 'General trainings'], ['programme', 'Assessor & induction'], ['profile', 'Profile & members'], ['management', 'Management & handover']].map(([key, label]) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>
        {tab === 'registrations' && <>
          <section className="managed-panel"><h2>Registrations & payment status</h2>{!data.applications.length && <p>No training registrations yet.</p>}{data.applications.map(item => <div key={item.id} className="managed-record"><div><strong>{item.training?.title}</strong><p>{item.applicationNumber} · {item.status} {item.paymentWaived ? '· Complimentary' : ''}</p><p>{item.payments?.map(payment => `${payment.status}: ${payment.currency || item.currency} ${payment.receivedAmount ?? payment.amount}`).join(' · ') || 'No payment submitted'}</p></div><Link className="btn btn-secondary" to={`/dashboard/admin/trainings/${item.trainingId}`}>Training workspace</Link></div>)}</section>
          <ActionForm action={registrationMode} title="Register in a training" button="Submit registration">
            <Select name="trainingId" label="Training"><option value="">Select training</option>{data.trainings.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</Select>
            <Select name="registrationMode" label="Registration route" value={registrationMode} onChange={event => setRegistrationMode(event.target.value)}><option value="register-payment">Paid registration</option><option value="register">Free training</option><option value="complimentary">Complimentary registration</option><option value="late-registration">Late / retrospective registration</option></Select>
            {profile.accountType === 'ORGANISATION' && <fieldset className="managed-wide"><legend>Select organisation participants</legend>{data.members.map(member => <label key={member.id} className="managed-check"><input type="checkbox" name="memberIds" value={member.id} />{member.fullName}</label>)}{!data.members.length && <p>Add members in Profile & members first.</p>}</fieldset>}
            {registrationMode === 'register-payment' && <PaymentFields />}
            {['complimentary', 'late-registration'].includes(registrationMode) && <Field name="reason" label="Reason for exception" maxLength={1000} />}
            {registrationMode === 'late-registration' && <><Select name="currency" label="Currency"><option>INR</option><option>USD</option></Select><label className="managed-check"><input type="checkbox" name="attendanceConfirmed" value="true" /> Attendance has been confirmed (retrospective only)</label><p className="field-hint">Retrospective registration requires Super Admin access. This does not waive payment.</p></>}
          </ActionForm>
          {data.applications.some(item => !item.paymentWaived && item.status !== 'REJECTED' && !item.paymentSummary?.fullyPaid) && <ActionForm action="payment" title="Submit another payment" button="Send for review"><Select name="applicationId" label="Registration"><option value="">Select registration</option>{data.applications.filter(item => !item.paymentWaived && item.status !== 'REJECTED' && !item.paymentSummary?.fullyPaid).map(item => <option key={item.id} value={item.id}>{item.training?.title} · {item.applicationNumber}</option>)}</Select><PaymentFields /></ActionForm>}
        </>}
        {tab === 'profile' && <>
          <ActionForm action="profile" title="Contact details"><ContactFields key={profile.id} profile={profile} /></ActionForm>
          {profile.accountType === 'ORGANISATION' && <><section className="managed-panel"><h2>Organisation members</h2>{data.members.map(member => <div className="managed-record" key={member.id}><span>{member.fullName} · {member.email || 'No email'}</span><form onSubmit={event => perform(event, 'remove-member')}><input type="hidden" name="memberId" value={member.id} /><button disabled={busy} className="btn btn-secondary">Remove member</button></form></div>)}</section><ActionForm action="member" title="Add organisation member" button="Add member"><Field name="fullName" label="Full name" /><Field name="email" label="Email (optional)" type="email" required={false} /><Field name="certificateDisplayName" label="Certificate name" /></ActionForm></>}
        </>}
        {tab === 'programme' && (profile.accountType === 'ORGANISATION' ? <p className="managed-panel">Assessor and induction accounts belong to individuals. Create a separate managed individual account for each candidate.</p> : !data.account ? <ActionForm action="programme-account" title="Apply for programme account eligibility" button="Submit for eligibility review"><ProgrammeFields profile={profile} /></ActionForm> : <>
          <section className="managed-panel"><h2>Programme status</h2>{data.account.applications.map(item => <p key={item.id}>{item.pathway.replaceAll('_', ' ')} · {item.status}</p>)}{data.account.preRegistrations.map(item => <div key={item.id} className="managed-record"><div><strong>{item.course.title}</strong><p>{item.status.replaceAll('_', ' ')} {item.reviewReason ? `— ${item.reviewReason}` : ''}</p></div></div>)}</section>
          <ActionForm action="pre-registration" title="Course pre-registration" button="Submit for review"><Select name="courseId" label="Eligible course" value={courseId} onChange={event => setCourseId(event.target.value)}><option value="">Select course</option>{data.courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}</Select>
            <Field name="currentOrganizationName" label="Current organisation" /><Field name="designation" label="Designation" /><Field name="relevantExperienceYears" label="Relevant experience (years)" type="number" min="0" max="99" step="0.1" />
            <fieldset className="managed-wide"><legend>Fields of expertise</legend>{(data.expertise?.[selectedCourse?.applicationType] || []).map(value => <label key={value} className="managed-check"><input type="checkbox" name="expertiseAreas" value={value} />{value}</label>)}</fieldset>
            <Field name="permanentAddress" label="Permanent address" value={data.account.address} /><Field name="state" label="State" value={data.account.state} /><Field name="postalCode" label="Postal code" value={data.account.postalCode} />
            <Field name="qualification" label="Highest qualification certificate" type="file" required={!data.account.preRegistrations.some(item => String(item.courseId) === courseId)} accept=".pdf,.png,.jpg,.jpeg,.webp" /><Field name="cv" label="CV" type="file" required={!data.account.preRegistrations.some(item => String(item.courseId) === courseId)} accept=".pdf,.png,.jpg,.jpeg,.webp" /><Field name="qadx" label="QADXE certificate (optional)" type="file" required={false} accept=".pdf,.png,.jpg,.jpeg,.webp" />
            <p className="managed-wide field-hint">Eligibility review is required, including for free courses. Free course registration completes after approval.</p>
          </ActionForm>
          <ActionForm action="programme-payment" title="Programme payment" button="Send for review"><Select name="preRegistrationId" label="Approved pre-registration"><option value="">Select course awaiting payment</option>{data.account.preRegistrations.filter(item => item.status === 'PAYMENT_PENDING').map(item => <option key={item.id} value={item.id}>{item.course.title}</option>)}</Select><PaymentFields programme /></ActionForm>
          <ActionForm action="programme-profile" title="Request programme profile changes" button="Submit changes for approval"><ProgrammeFields profile={profile} account={data.account} /></ActionForm>
        </>)}
        {tab === 'management' && <>
          <section className="managed-panel"><h2>Authorisation record</h2><p>Contact: {profile.managementContact}</p><p>Reason: {profile.managementReason}</p><p>Authorisation: {profile.managementConsent}</p><p>Managed since: {new Date(profile.managedSince).toLocaleString()}</p></section>
          <ActionForm action="request-handover" title="Hand over to the account holder" button="Authorise owner handover"><p className="managed-wide">The owner must open <strong>{window.location.origin}/account-handover</strong> and verify their own email within 24 hours. Do not request or enter their OTP yourself. Their records stay intact; all staff management access ends when they accept.</p><label className="managed-check"><input type="checkbox" required /> The account holder has requested self-service access.</label></ActionForm>
          {user.role === 'SUPER_ADMIN' && <ActionForm action="reassign" title="Change assigned administrator" button="Reassign management"><Select name="adminId" label="Administrator"><option value="">Choose administrator</option>{data.administrators.map(admin => <option key={admin.id} value={admin.id}>{admin.firstName} {admin.lastName} · {admin.email}</option>)}</Select></ActionForm>}
          {user.role === 'SUPER_ADMIN' && <ActionForm action="review-exception" title="Exceptional payment self-review" button="Approve with recorded exception"><p className="managed-wide">Normally another administrator reviews your uploads. Use this only when that is not possible. Your reason and decision will be audited.</p><Select name="paymentReference" label="Your pending payment submission"><option value="">Select payment</option>{data.applications.flatMap(item => (item.payments || []).filter(payment => payment.status === 'PENDING' && payment.submittedByAdminId === user.id).map(payment => <option key={`general:${payment.id}`} value={`general:${payment.id}`}>{item.training.title} — {item.currency} {payment.amount}</option>))}{data.account?.preRegistrations.flatMap(item => item.paymentSubmissions.filter(payment => payment.status === 'PENDING' && payment.submittedByAdminId === user.id).map(payment => <option key={`programme:${payment.id}`} value={`programme:${payment.id}`}>{item.course.title} — {payment.currency} {payment.amount}</option>))}</Select><Field name="receivedAmount" label="Amount actually received" type="number" min="0.01" step="0.01" /><Field name="reason" label="Why is an independent review not possible?" minLength={10} maxLength={1000} /><Field name="code" label="Fresh authenticator code" pattern="[0-9]{6}" inputMode="numeric" maxLength={6} /><label className="managed-check"><input type="checkbox" required /> I have independently checked the bank receipt and authorise this exception.</label></ActionForm>}
        </>}
      </>}
  </div></ActionContext.Provider>;
}
