import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { useToast } from '../../components/ui/Toast';
import TurnstileWidget from '../../components/auth/TurnstileWidget';
import EmailOtpForm from '../../components/auth/EmailOtpForm';
import useAuthConfig from '../../hooks/useAuthConfig';
import { InlineLoader } from '../../components/ui/Loader';

const TYPES = [
  ['TESTING_CALIBRATION', 'Testing & Calibration — ISO/IEC 17025'],
  ['MEDICAL_TESTING', 'Medical Testing — ISO 15189'],
  ['PROFICIENCY_TESTING_PROVIDER', 'Proficiency Testing Provider (PTP) — ISO/IEC 17043'],
  ['REFERENCE_MATERIAL_PRODUCER', 'Reference Material Producers (RMP) — ISO 17034'],
  ['INSPECTION_BODY', 'Inspection Bodies (IB) — ISO/IEC 17020'],
];

export default function AssessorRegister({ pathway = 'ASSESSOR_TRAINING' }) {
  const [form, setForm] = useState({ firstName:'', lastName:'', email:'', phone:'', address:'', city:'', state:'', country:'', postalCode:'', dateOfBirth:'', applicationTypes:[] });
  const [emailProof, setEmailProof] = useState('');
  const [step, setStep] = useState(1);
  const [turnstileToken, setTurnstileToken] = useState(''); const [loading, setLoading] = useState(false);
  const toast = useToast(); const navigate = useNavigate(); const { turnstileSiteKey } = useAuthConfig();
  const tokenChanged = useCallback(token => setTurnstileToken(token), []);
  const change = e => setForm(p => ({ ...p, [e.target.name]: e.target.value }));
  const submit = async e => { e.preventDefault(); setLoading(true); try { await api.post('/assessor-programme/register', { ...form, pathway, turnstileToken, emailProof }); toast.success('Application submitted. Sign in with an email code.'); navigate('/assessor/login'); } catch (err) { toast.error(err.response?.data?.message || 'Registration failed.'); } finally { setLoading(false); } };
  if (!emailProof) return <div className="auth-page"><div className="auth-card"><h1 className="auth-heading">Verify your email</h1><p className="auth-subtitle">Verify your email before registering. Existing IQAS users can use their same email.</p><EmailOtpForm purpose="REGISTER_ASSESSOR" initialEmail={form.email} onVerified={data => { setEmailProof(data.emailProof); setForm(value => ({ ...value, email: data.email })); }} /><Link to="/assessor/login">Already registered? Sign in</Link></div></div>;
  const fields = [['firstName','First name'],['lastName','Last name'],['email','Email address','email'],['phone','Phone number','tel'],['address','Address'],['city','City'],['state','State'],['country','Country'],['postalCode','Postal code'],['dateOfBirth','Date of birth','date']];
  return <div className="auth-page"><div className="auth-card" style={{ maxWidth: 760 }}>
    <div className="auth-logo">IQAS</div><h1 style={{ textAlign:'center' }}>{pathway === 'INDUCTION' ? 'Induction Course Registration' : 'Assessor Training Registration'}</h1>
    <p className="auth-subtitle">Registration is subject to admin verification.</p>
    <div className="form-progress" aria-label={`Step ${step} of 2`}><span style={{ width: `${step * 50}%` }}></span><p>Step {step} of 2 · {step === 1 ? 'Personal details' : 'Programme selection'}</p></div>
    <form className="auth-form" onSubmit={submit}>{step === 1 ? <><div className="form-grid">
      {fields.map(([name,label,type='text']) => <div className="form-group" key={name}><label className="form-label" htmlFor={`assessor-${name}`}>{label} *</label><input id={`assessor-${name}`} className="form-input" type={type} name={name} value={form[name]} onChange={change} required readOnly={name === 'email'} /></div>)}
    </div><button type="button" className="btn btn-primary" onClick={event => { const formElement = event.currentTarget.form; if (formElement.reportValidity()) setStep(2); }}>Continue</button></> : <>
    <button type="button" className="btn btn-secondary" onClick={() => setEmailProof('')}>Verify a different email / refresh verification</button>
    <fieldset className="form-group"><legend className="form-label">Types of application * (select all that apply)</legend><div className="checkbox-grid">{TYPES.map(([v,l]) => <label className="checkbox-option" key={v}><input type="checkbox" checked={form.applicationTypes.includes(v)} onChange={e=>setForm(p=>({...p,applicationTypes:e.target.checked?[...p.applicationTypes,v]:p.applicationTypes.filter(x=>x!==v)}))}/><span>{l}</span></label>)}</div></fieldset>
    <TurnstileWidget siteKey={turnstileSiteKey} onToken={tokenChanged} />
    <div className="form-step-actions"><button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>Back</button><button className="btn btn-primary" disabled={loading || !turnstileToken || !form.applicationTypes.length}>{loading ? <InlineLoader /> : 'Submit application'}</button></div></>}</form>
    <div className="auth-footer">Already registered? <Link to="/assessor/login">Sign in</Link> · <Link to="/assessor">Back to programme</Link></div>
  </div></div>;
}
