import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../../components/ui/Toast';
import { InlineLoader } from '../../components/ui/Loader';
import api from '../../api/axios';
import { User, Mail, Phone } from 'lucide-react';
import EmailOtpForm from '../../components/auth/EmailOtpForm';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/max';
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
  if (!country) return digits;
  return new AsYouType(country).input(digits);
};

export default function RegisterPage() {
  const [form, setForm] = useState({
    firstName: '', lastName: '', organizationName: '', email: '',
    country: 'IN', phone: '', accountType: 'INDIVIDUAL',
    addressLine: '', city: '', state: '', addressCountry: 'India', postalCode: '',
  });
  const [countryQuery, setCountryQuery] = useState('India (+91)');
  const [countryOpen, setCountryOpen] = useState(false);
  const [activeCountryIndex, setActiveCountryIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [emailProof, setEmailProof] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const toast = useToast();
  const navigate = useNavigate();
  const { turnstileSiteKey } = useAuthConfig();
  const onTurnstileToken = useCallback(token => setTurnstileToken(token), []);

  const onChange = (e) => setForm(p => ({ ...p, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.phone.trim()) {
      toast.error('Phone number is required.');
      return;
    }
    if (!form.country) {
      toast.error('Select a valid country.');
      return;
    }
    if (!form.state.trim() || !form.addressCountry.trim()) {
      toast.error('State and country are required.');
      return;
    }
    const parsedPhone = parsePhoneNumberFromString(form.phone, form.country);
    if (!parsedPhone?.isValid() || !CONSUMER_PHONE_TYPES.has(parsedPhone.getType())) {
      toast.error('Enter a valid consumer mobile or landline number for the selected country.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/v1/auth/register', {
        ...form,
        country: form.country,
        phone: form.phone,
        turnstileToken,
        emailProof,
      });
      toast.success('Account created. Sign in using an email code.');
      navigate('/login/user');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const inputIcon = (Icon) => (
    <Icon size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
  );

  const field = (id, name, type, placeholder, Icon, required = true) => (
    <div className="form-group">
      <label className="form-label" htmlFor={id} style={{ textTransform: 'capitalize' }}>
        {name.replace(/([A-Z])/g, ' $1')}{required && <span style={{ color: 'var(--rose)' }}> *</span>}
      </label>
      <div style={{ position: 'relative' }}>
        {type === 'password' ? (
          <PasswordInput id={id} name={name} className="form-input" leadingIcon={Icon}
            autoComplete="new-password" placeholder={placeholder}
            value={form[name]} onChange={onChange} required={required} />
        ) : (
          <>
            {inputIcon(Icon)}
            <input id={id} type={type} name={name} className="form-input" style={{ paddingLeft: 36 }}
              placeholder={placeholder} value={form[name]} onChange={onChange} required={required} readOnly={name === 'email'} />
          </>
        )}
      </div>
    </div>
  );

  const filteredCountries = useMemo(() => {
    const query = countryQuery.trim().toLowerCase().replace(/^\+/, '').split('(')[0].trim();
    if (!query) return COUNTRY_OPTIONS.slice(0, 8);
    return COUNTRY_OPTIONS.filter(option =>
      option.name.toLowerCase().startsWith(query) ||
      option.country.toLowerCase().startsWith(query) ||
      option.callingCode.startsWith(query)
    ).slice(0, 8);
  }, [countryQuery]);

  if (!emailProof) return <div className="auth-page"><div className="auth-card"><h1 className="auth-heading">Verify your email</h1><p className="auth-subtitle">No password needed. Verify your email before creating your account.</p><EmailOtpForm purpose="REGISTER_USER" initialEmail={form.email} onVerified={data => { setEmailProof(data.emailProof); setForm(value => ({ ...value, email: data.email })); }} /><Link to="/login/user">Already registered? Sign in</Link></div></div>;

  const selectCountry = option => {
    setForm(previous => ({
      ...previous,
      country: option.country,
      phone: previous.phone
        ? formatNationalNumber(previous.phone, option.country)
        : '',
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

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">IQAS</div>
        <p className="auth-subtitle">Create your free account</p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-account-type">Account Type <span style={{ color: 'var(--rose)' }}>*</span></label>
            <select id="reg-account-type" name="accountType" className="form-input"
              value={form.accountType} onChange={onChange}>
              <option value="INDIVIDUAL">Individual</option>
              <option value="ORGANISATION">Organisation</option>
            </select>
          </div>
          {form.accountType === 'INDIVIDUAL' ? (
            <div className="form-grid">
              {field('reg-first', 'firstName', 'text', 'John', User)}
              {field('reg-last', 'lastName', 'text', 'Doe', User)}
            </div>
          ) : (
            field('reg-organisation', 'organizationName', 'text', 'Organisation name', User)
          )}
          {field('reg-email', 'email', 'email', 'you@example.com', Mail)}
          <button type="button" className="btn btn-secondary" onClick={() => setEmailProof('')}>Verify a different email / refresh verification</button>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-phone">Phone <span style={{ color: 'var(--rose)' }}>*</span></label>
            <div className="phone-input-grid">
              <div className="country-combobox">
                <input id="reg-country" type="text" className="form-input" role="combobox"
                  aria-label="Country and calling code" aria-expanded={countryOpen}
                  aria-controls="country-options" aria-autocomplete="list"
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
                  <div id="country-options" className="country-options" role="listbox">
                    {filteredCountries.length > 0 ? filteredCountries.map((option, index) => (
                      <button type="button" role="option" aria-selected={index === activeCountryIndex}
                        key={option.country} className={`country-option ${index === activeCountryIndex ? 'active' : ''}`}
                        onMouseDown={() => selectCountry(option)}>
                        <span>{option.name}</span>
                        <strong>+{option.callingCode}</strong>
                      </button>
                    )) : (
                      <div className="country-empty">No matching country</div>
                    )}
                  </div>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                {inputIcon(Phone)}
                <input id="reg-phone" type="tel" name="phone" className="form-input"
                  style={{ paddingLeft: 36 }} inputMode="tel" maxLength={18}
                  required aria-required="true"
                  autoComplete="tel-national" placeholder="Phone number" value={form.phone}
                  onChange={event => setForm(previous => ({
                    ...previous,
                    phone: formatNationalNumber(event.target.value, previous.country),
                  }))} />
              </div>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-address">Address</label>
            <textarea id="reg-address" name="addressLine" className="form-input"
              placeholder="Street address (optional)" value={form.addressLine} onChange={onChange} />
          </div>
          <div className="form-grid">
            {field('reg-city', 'city', 'text', 'City (optional)', User, false)}
            {field('reg-state', 'state', 'text', 'State / Province', User)}
            {field('reg-address-country', 'addressCountry', 'text', 'Country', User)}
            {field('reg-postal', 'postalCode', 'text', 'Postal code (optional)', User, false)}
          </div>

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={onTurnstileToken} />
          <button id="reg-submit" type="submit" className="btn btn-primary" style={{ marginTop: 8 }} disabled={loading || !turnstileToken}>
            {loading ? <InlineLoader /> : 'Create Account'}
          </button>
        </form>

        <div className="auth-footer">
          Already have an account? <Link to="/login/user">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
