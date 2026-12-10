import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, FileText, Phone, ShieldCheck } from 'lucide-react';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/max';
import api from '../../api/axios';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import { useAuth } from '../../context/AuthContext';
import TurnstileWidget from '../../components/auth/TurnstileWidget';
import useAuthConfig from '../../hooks/useAuthConfig';
import PasswordInput from '../../components/auth/PasswordInput';

const CONSUMER_PHONE_TYPES = new Set(['MOBILE', 'FIXED_LINE', 'FIXED_LINE_OR_MOBILE']);
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRY_OPTIONS = getCountries()
  .map(country => ({
    country,
    name: regionNames.of(country) || country,
    callingCode: getCountryCallingCode(country),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
const formatNationalNumber = (value, country) => {
  const digits = value.replace(/\D/g, '').slice(0, 15);
  return country ? new AsYouType(country).input(digits) : digits;
};

export default function TrainerInvitationPage() {
  const { token } = useParams();
  const [invitation, setInvitation] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const { user, login } = useAuth();
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', country: 'IN', phone: '', password: '',
    expertise: '', yearsExperience: '', termsAccepted: false, resume: null,
  });
  const [countryQuery, setCountryQuery] = useState('India (+91)');
  const [countryOpen, setCountryOpen] = useState(false);
  const [activeCountryIndex, setActiveCountryIndex] = useState(0);
  const { turnstileSiteKey } = useAuthConfig();
  const onTurnstileToken = useCallback(value => setTurnstileToken(value), []);

  const filteredCountries = useMemo(() => {
    const query = countryQuery.trim().toLowerCase().replace(/^\+/, '').split('(')[0].trim();
    if (!query) return COUNTRY_OPTIONS.slice(0, 8);
    return COUNTRY_OPTIONS.filter(option =>
      option.name.toLowerCase().startsWith(query)
      || option.country.toLowerCase().startsWith(query)
      || option.callingCode.startsWith(query)
    ).slice(0, 8);
  }, [countryQuery]);

  const selectCountry = option => {
    setForm(previous => ({
      ...previous,
      country: option.country,
      phone: previous.phone ? formatNationalNumber(previous.phone, option.country) : '',
    }));
    setCountryQuery(`${option.name} (+${option.callingCode})`);
    setCountryOpen(false);
    setActiveCountryIndex(0);
  };

  const handleCountryKeyDown = event => {
    if (!countryOpen || filteredCountries.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveCountryIndex(index => Math.min(index + 1, filteredCountries.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveCountryIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectCountry(filteredCountries[activeCountryIndex]);
    } else if (event.key === 'Escape') {
      setCountryOpen(false);
    }
  };

  useEffect(() => {
    api.get(`/v1/trainer-onboarding/invitations/${token}`)
      .then(({ data }) => {
        setInvitation(data.data);
        setForm(previous => ({
          ...previous,
          firstName: data.data.firstName,
          lastName: data.data.lastName,
          email: data.data.email,
        }));
      })
      .catch(err => setError(err.response?.data?.message || 'This invitation is not available.'));
  }, [token]);

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!form.country) {
      setError('Select a valid country and calling code.');
      return;
    }
    const parsedPhone = parsePhoneNumberFromString(form.phone, form.country);
    if (!parsedPhone?.isValid() || !CONSUMER_PHONE_TYPES.has(parsedPhone.getType())) {
      setError('Enter a valid consumer mobile or landline number for the selected country.');
      return;
    }
    setSubmitting(true);
    const payload = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (value !== null) payload.append(key, key === 'phone' ? parsedPhone.number : value);
    });
    payload.append('turnstileToken', turnstileToken);
    try {
      const response = await api.post(`/v1/trainer-onboarding/invitations/${token}/submit`, payload);
      if (user?.id === response.data.data.id) {
        login({ ...user, ...response.data.data });
      }
      setComplete(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to submit trainer verification.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!invitation && !error) return <Loader fullPage />;
  if (complete) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ maxWidth: 560, textAlign: 'center' }}>
          <CheckCircle2 size={48} color="var(--emerald)" />
          <h1 style={{ marginTop: 16 }}>Verification submitted</h1>
          <p className="auth-subtitle">Your account is active and your information is awaiting administrator review.</p>
          <Link className="btn btn-primary" to="/login/trainer">Continue to Trainer Login</Link>
        </div>
      </div>
    );
  }
  if (error && !invitation) {
    return <div className="auth-page"><div className="auth-card"><h1>Invitation unavailable</h1><p className="form-error">{error}</p></div></div>;
  }

  return (
    <div className="auth-page" style={{ paddingBlock: 32 }}>
      <div className="auth-card" style={{ maxWidth: 720 }}>
        <div className="auth-logo">IQAS</div>
        <h1 style={{ textAlign: 'center' }}>Trainer verification</h1>
        <p className="auth-subtitle">Complete your account details. Your teaching access begins after administrator approval.</p>
        <form className="auth-form" onSubmit={submit}>
          <div className="form-grid">
            <div className="form-group"><label className="form-label">First name *</label><input className="form-input" value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} required /></div>
            <div className="form-group"><label className="form-label">Last name *</label><input className="form-input" value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} required /></div>
          </div>
          <div className="form-group"><label className="form-label">Email *</label><input className="form-input" type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required /></div>
          <p style={{ color: 'var(--text-muted)', fontSize: '.75rem', marginTop: -8 }}>If corrected, this email will replace the address originally used for the invitation.</p>
          <div className="form-group">
            <label className="form-label" htmlFor="trainer-phone">Phone <span style={{ color: 'var(--rose)' }}>*</span></label>
            <div className="phone-input-grid">
              <div className="country-combobox">
                <input id="trainer-country" type="text" className="form-input" role="combobox"
                  aria-label="Country and calling code" aria-expanded={countryOpen}
                  aria-controls="trainer-country-options" aria-autocomplete="list"
                  autoComplete="off" value={countryQuery}
                  onFocus={event => { setCountryOpen(true); event.target.select(); }}
                  onBlur={() => window.setTimeout(() => setCountryOpen(false), 150)}
                  onKeyDown={handleCountryKeyDown}
                  onChange={event => {
                    setCountryQuery(event.target.value);
                    setForm(previous => ({ ...previous, country: '' }));
                    setCountryOpen(true);
                    setActiveCountryIndex(0);
                  }} />
                {countryOpen && (
                  <div id="trainer-country-options" className="country-options" role="listbox">
                    {filteredCountries.length > 0 ? filteredCountries.map((option, index) => (
                      <button type="button" role="option" aria-selected={index === activeCountryIndex}
                        key={option.country} className={`country-option ${index === activeCountryIndex ? 'active' : ''}`}
                        onMouseDown={() => selectCountry(option)}>
                        <span>{option.name}</span>
                        <strong>+{option.callingCode}</strong>
                      </button>
                    )) : <div className="country-empty">No matching country</div>}
                  </div>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <Phone size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input id="trainer-phone" type="tel" className="form-input"
                  style={{ paddingLeft: 36 }} inputMode="tel" maxLength={18}
                  required aria-required="true" autoComplete="tel-national"
                  placeholder="Phone number" value={form.phone}
                  onChange={event => setForm(previous => ({
                    ...previous,
                    phone: formatNationalNumber(event.target.value, previous.country),
                  }))} />
              </div>
            </div>
          </div>
          <div className="form-group"><label className="form-label" htmlFor="trainer-invite-password">Create password *</label><PasswordInput id="trainer-invite-password" className="form-input" minLength="12" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required /></div>
          <div className="form-group"><label className="form-label">Areas of expertise</label><textarea className="form-input" rows="3" maxLength={1000} value={form.expertise} onChange={e => { const value = e.target.value; if (value.trim().split(/\s+/).filter(Boolean).length <= 50) setForm({ ...form, expertise: value }); }} /><small style={{ color: 'var(--text-muted)' }}>{form.expertise.trim().split(/\s+/).filter(Boolean).length}/50 words</small></div>
          <div className="form-group"><label className="form-label">Years of experience</label><input className="form-input" type="number" min="0" max="80" value={form.yearsExperience} onChange={e => setForm({ ...form, yearsExperience: e.target.value })} /></div>
          <label className="file-upload" style={{ display: 'block' }}>
            <FileText size={22} /> {form.resume ? form.resume.name : 'Choose resume PDF (maximum 5 MB) *'}
            <input type="file" accept="application/pdf,.pdf" onChange={e => setForm({ ...form, resume: e.target.files[0] || null })} required />
          </label>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '.875rem' }}>
            <input type="checkbox" checked={form.termsAccepted} onChange={e => setForm({ ...form, termsAccepted: e.target.checked })} required />
            <span>I confirm that the information I have provided is true and accurate.</span>
          </label>
          {error && <div className="form-error">{error}</div>}
          <TurnstileWidget siteKey={turnstileSiteKey} onToken={onTurnstileToken} />
          <button className="btn btn-primary" disabled={submitting || !turnstileToken}>{submitting ? <InlineLoader /> : <><ShieldCheck size={16} /> Submit for verification</>}</button>
        </form>
      </div>
    </div>
  );
}
