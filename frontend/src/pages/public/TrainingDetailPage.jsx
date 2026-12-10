import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Calendar, Clock, User, ArrowLeft, CheckCircle, GraduationCap, Upload, CalendarPlus } from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import Badge from '../../components/ui/Badge';
import Loader from '../../components/ui/Loader';
import { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/axios';
import { formatDateTime, formatCurrency } from '../../utils/formatters';
import PaymentQrPanel from '../../components/payment/PaymentQrPanel';
import SiteFooter from '../../components/layout/SiteFooter';
import { downloadCalendarEvent } from '../../utils/calendar';

const PAYMENT_METHODS = ['UPI', 'NET_BANKING'];

export default function TrainingDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const showError = toast.error;
  const navigate = useNavigate();
  const [training, setTraining] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [organizationMembers, setOrganizationMembers] = useState([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [registeredMemberIds, setRegisteredMemberIds] = useState([]);
  const [paymentForm, setPaymentForm] = useState({
    currency: 'INR',
    gstNumber: '',
    paymentMethod: 'UPI',
    transactionId: '',
    screenshot: null,
  });
  const selectedCurrency = paymentForm.currency;
  const attendeeCount = user?.accountType === 'ORGANISATION' ? selectedMemberIds.length : 1;
  const perPersonPrice = Number(selectedCurrency === 'USD' ? training?.priceUSD : training?.price);
  const selectedPrice = perPersonPrice * attendeeCount;
  const selectedGstRate = selectedCurrency === 'INR' && selectedPrice > 0 ? 18 : 0;
  const selectedTotal = selectedPrice * (1 + selectedGstRate / 100);
  const isPaidTraining = Number(training?.price) > 0 || Number(training?.priceUSD) > 0;
  const isCompletedTraining = training?.status === 'COMPLETED'
    || (training?.endTime && new Date(training.endTime).getTime() < Date.now());
  const hasAssignedTrainers = Boolean(training?.trainerAssignments?.length);

  useEffect(() => {
    api.get(`/v1/trainings/${id}`).then(res => setTraining(res.data.data)).catch(() => showError('Training not found')).finally(() => setLoading(false));
  }, [id, showError]);

  useEffect(() => {
    if (!training) return undefined;
    document.title = `${training.title} | IQAS`;
    return undefined;
  }, [training]);

  useEffect(() => {
    if (user?.accountType === 'ORGANISATION') {
      Promise.all([
        api.get('/v1/users/me/organization-members'),
        api.get('/v1/applications/my'),
      ])
        .then(([membersResponse, applicationsResponse]) => {
          setOrganizationMembers(membersResponse.data.data);
          const existing = applicationsResponse.data.data.find(
            application => String(application.training?.id) === String(id)
          );
          setRegisteredMemberIds(
            (existing?.attendees || [])
              .map(attendee => attendee.organizationMemberId)
              .filter(Boolean)
          );
        })
        .catch(() => setOrganizationMembers([]));
    }
  }, [id, user?.accountType]);

  const handleApply = async () => {
    if (isCompletedTraining) {
      toast.error('Registration is closed because this training has ended.');
      return;
    }
    if (!user) { navigate('/login/user'); return; }
    if (user.accountType === 'ORGANISATION' && selectedMemberIds.length === 0) {
      toast.error('Select at least one organisation member to attend.');
      return;
    }
    if (isPaidTraining) {
      setPaymentOpen(true);
      return;
    }
    setApplying(true);
    try {
      await api.post('/v1/applications', { trainingId: id, memberIds: selectedMemberIds });
      if (user.accountType === 'ORGANISATION') {
        setRegisteredMemberIds(previous => [...new Set([...previous, ...selectedMemberIds])]);
        setSelectedMemberIds([]);
      } else {
        setApplied(true);
      }
      toast.success('Free training registration approved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Application failed.');
    } finally {
      setApplying(false);
    }
  };

  const handlePaidApply = async () => {
    if (isCompletedTraining) {
      setPaymentOpen(false);
      toast.error('Payments cannot be submitted for a completed training.');
      return;
    }
    if (!paymentForm.transactionId.trim() || !paymentForm.screenshot) {
      toast.error('Transaction ID and payment screenshot are required.');
      return;
    }
    if (
      paymentForm.currency === 'INR'
      && paymentForm.gstNumber
      && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(paymentForm.gstNumber)
    ) {
      toast.error('Enter a valid 15-character GSTIN or leave the GST number blank.');
      return;
    }

    setApplying(true);
    try {
      const formData = new FormData();
      formData.append('trainingId', id);
      formData.append('paymentMethod', paymentForm.paymentMethod);
      formData.append('currency', paymentForm.currency);
      if (user?.accountType === 'ORGANISATION') {
        formData.append('memberIds', JSON.stringify(selectedMemberIds));
      }
      if (paymentForm.currency === 'INR' && paymentForm.gstNumber.trim()) {
        formData.append('gstNumber', paymentForm.gstNumber.trim().toUpperCase());
      }
      formData.append('transactionId', paymentForm.transactionId.trim());
      formData.append('screenshot', paymentForm.screenshot);
      await api.post('/payments/apply', formData);
      if (user?.accountType === 'ORGANISATION') {
        setRegisteredMemberIds(previous => [...new Set([...previous, ...selectedMemberIds])]);
        setSelectedMemberIds([]);
      } else {
        setApplied(true);
      }
      setPaymentOpen(false);
      toast.success('Application and payment submitted for review!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Application submission failed.');
    } finally {
      setApplying(false);
    }
  };

  if (loading) return <><Navbar /><Loader /></>;
  if (!training) return <><Navbar /><div className="container" style={{ padding: '60px 24px', textAlign: 'center' }}><p>Training not found.</p><Link to="/trainings">Back to Trainings</Link></div></>;

  return (
    <div>
      <Navbar />
      <div className="container" style={{ padding: '40px 24px', maxWidth: 900, margin: '0 auto' }} itemScope itemType="https://schema.org/Course">
        <meta itemProp="provider" content="IQAS" />
        <Link to="/trainings" className="btn btn-secondary btn-sm" style={{ marginBottom: 24, display: 'inline-flex' }}>
          <ArrowLeft size={15} /> Back to Trainings
        </Link>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 24, alignItems: 'start' }}>
          {/* Main */}
          <div>
            {training.imageUrl ? (
              <img
                src={training.imageUrl}
                alt={training.title}
                decoding="async"
                fetchPriority="high"
                style={{ width: '100%', height: 280, objectFit: 'cover', borderRadius: 'var(--radius-lg)', marginBottom: 24 }}
              />
            ) : (
              <div className="training-detail-placeholder"><GraduationCap size={54} aria-hidden="true" /></div>
            )}

            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <Badge value={training.mode} type="mode" />
              <Badge value={training.status} />
            </div>

            <h1 style={{ fontSize: '1.75rem', marginBottom: 12 }} itemProp="name">{training.title}</h1>
            <p style={{ lineHeight: 1.8, marginBottom: 24, color: 'var(--text-secondary)' }} itemProp="description">{training.description}</p>

          </div>

          {/* Sidebar */}
          <div style={{ position: 'sticky', top: 80 }}>
            <div className="card card-glow">
              {!isCompletedTraining && <>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>India: {formatCurrency(training.price, 'INR')} + 18% GST</div>
                {Number(training.priceUSD) > 0 && (
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    International: {formatCurrency(training.priceUSD, 'USD')}
                  </div>
                )}
                <div style={{ fontSize: '2rem', fontWeight: 900, margin: '7px 0 20px' }}>
                  {formatCurrency(Number(training.price) * 1.18, 'INR')}
                </div>
              </>}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
                {[
                  [<Calendar key="date" size={14} />, 'Starts', formatDateTime(training.startTime, training.timezone)],
                  [<Clock key="time" size={14} />, 'Ends', formatDateTime(training.endTime, training.timezone)],
                  ...(!isCompletedTraining
                    ? [[<Calendar key="deadline" size={14} />, 'Reg. Deadline', formatDateTime(training.registrationDeadline, training.timezone)]]
                    : []),
                  ...(hasAssignedTrainers
                    ? [[<User key="trainer" size={14} />, 'Trainers', training.trainerAssignments.map(item => `${item.trainer.firstName} ${item.trainer.lastName}`).join(', ')]]
                    : []),
                ].map(([icon, label, val]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>{icon} {label}</span>
                    <span style={{ fontWeight: 600 }}>{val}</span>
                  </div>
                ))}
              </div>
              <hr className="divider" />
              {!isCompletedTraining && training.startTime && training.endTime && <button type="button" className="btn btn-secondary w-full" style={{ marginBottom: 12 }} onClick={() => downloadCalendarEvent({ title: training.title, description: training.description, startTime: training.startTime, endTime: training.endTime, location: training.location || training.meetingLink, url: window.location.href })}><CalendarPlus size={16} /> Add to calendar</button>}

              {!isCompletedTraining && user?.role === 'USER' && user.accountType === 'ORGANISATION' && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBottom: 8 }}>
                    Select Attendees ({selectedMemberIds.length})
                  </div>
                  {organizationMembers.length === 0 ? (
                    <p style={{ color: 'var(--amber)', fontSize: '0.8125rem' }}>
                      Add organisation members from your Profile before registering.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: 7, maxHeight: 180, overflowY: 'auto' }}>
                      {organizationMembers.map(member => (
                        <label key={member.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.8125rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={selectedMemberIds.includes(member.id)}
                            disabled={registeredMemberIds.includes(member.id)}
                            onChange={event => setSelectedMemberIds(previous => event.target.checked
                              ? [...previous, member.id]
                              : previous.filter(idValue => idValue !== member.id))} />
                          <span>
                            <strong>{member.fullName}</strong>
                            <span style={{ display: 'block', color: 'var(--text-muted)' }}>{member.certificateDisplayName}</span>
                            {member.email && (
                              <span style={{ display: 'block', color: 'var(--text-muted)' }}>{member.email}</span>
                            )}
                            {registeredMemberIds.includes(member.id) && (
                              <span style={{ display: 'block', color: 'var(--emerald)' }}>Already registered</span>
                            )}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  {selectedMemberIds.length > 0 && (
                    <div style={{ marginTop: 10, color: 'var(--cyan-light)', fontSize: '0.8125rem', fontWeight: 700 }}>
                      Total for {selectedMemberIds.length} attendee{selectedMemberIds.length === 1 ? '' : 's'}:{' '}
                      {formatCurrency(Number(training.price) * 1.18 * selectedMemberIds.length, 'INR')}
                    </div>
                  )}
                </div>
              )}

              {isCompletedTraining ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem', fontWeight: 600 }}>
                  This training has been completed. Public registration is closed.
                </p>
              ) : applied ? (
                <div style={{ textAlign: 'center', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 600 }}>
                  <CheckCircle size={18} /> {isPaidTraining ? 'Payment Under Review' : 'Registration Approved'}
                </div>
              ) : user?.role === 'USER' ? (
                <button id="apply-btn" className="btn btn-primary w-full" onClick={handleApply} disabled={applying}>
                  {applying ? <InlineLoader /> : isPaidTraining ? 'Apply & Submit Payment' : 'Apply Free'}
                </button>
              ) : !user ? (
                <Link to="/login/user" className="btn btn-primary w-full" style={{ justifyContent: 'center' }}>Login to Apply</Link>
              ) : (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>Admin / Trainer accounts cannot apply.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <Modal open={paymentOpen && !isCompletedTraining} onClose={() => !applying && setPaymentOpen(false)} title="Complete Application"
        size={paymentForm.paymentMethod === 'NET_BANKING' ? 'xl' : 'lg'}>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 4 }}>
          Submit payment evidence for <strong style={{ color: 'var(--text-primary)' }}>{training.title}</strong>.
          Your application will be created only after this form is submitted.
        </p>
        <div className={`payment-dialog-grid ${paymentForm.paymentMethod === 'NET_BANKING' ? 'payment-dialog-grid-bank' : ''}`}>
          <aside>
            <PaymentQrPanel amount={selectedTotal} currency={selectedCurrency} paymentMethod={paymentForm.paymentMethod} />
          </aside>
          <div>
            <div style={{ padding: 14, background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: 'var(--radius-md)', marginBottom: 18 }}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label className="form-label" htmlFor="apply-currency">Paying as</label>
                <select id="apply-currency" className="form-input" value={paymentForm.currency}
                  onChange={event => setPaymentForm(previous => ({ ...previous, currency: event.target.value }))}>
                  <option value="INR">India — INR (18% GST)</option>
                  {Number(training.priceUSD) > 0 && <option value="USD">International — USD</option>}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', marginBottom: 7 }}>
                <span style={{ color: 'var(--text-muted)' }}>Application fee ({attendeeCount} attendee{attendeeCount === 1 ? '' : 's'})</span><strong>{formatCurrency(selectedPrice, selectedCurrency)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', marginBottom: 9 }}>
                <span style={{ color: 'var(--text-muted)' }}>GST ({selectedGstRate}%)</span><strong>{formatCurrency(selectedPrice * selectedGstRate / 100, selectedCurrency)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 9, color: 'var(--indigo-light)' }}>
                <strong>Total to pay</strong><strong>{formatCurrency(selectedTotal, selectedCurrency)}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="apply-payment-method">Payment Method</label>
                <select id="apply-payment-method" className="form-input" value={paymentForm.paymentMethod}
                  onChange={event => setPaymentForm(previous => ({ ...previous, paymentMethod: event.target.value }))}>
                  {PAYMENT_METHODS.map(method => <option key={method} value={method}>{method}</option>)}
                </select>
              </div>
              {paymentForm.currency === 'INR' && (
                <div className="form-group">
                  <label className="form-label" htmlFor="apply-gst-number">
                    GST Number <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
                  </label>
                  <input id="apply-gst-number" className="form-input" type="text"
                    value={paymentForm.gstNumber} maxLength={15}
                    placeholder="For example: 27ABCDE1234F1Z5"
                    autoCapitalize="characters" spellCheck="false"
                    onChange={event => setPaymentForm(previous => ({
                      ...previous,
                      gstNumber: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15),
                    }))} />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 5 }}>
                    Add this only if you want the GSTIN recorded with your application.
                  </span>
                </div>
              )}
              <div className="form-group">
                <label className="form-label" htmlFor="apply-transaction-id">Transaction ID / Reference</label>
                <input id="apply-transaction-id" className="form-input" maxLength={100}
                  placeholder="Enter transaction reference number" value={paymentForm.transactionId}
                  onChange={event => setPaymentForm(previous => ({ ...previous, transactionId: event.target.value }))} />
              </div>
              <div className="form-group">
                <span className="form-label">Payment Screenshot</span>
                <label className="file-upload">
                  <input type="file" accept="image/png,image/jpeg"
                    onChange={event => setPaymentForm(previous => ({ ...previous, screenshot: event.target.files[0] || null }))} />
                  <Upload size={20} style={{ margin: '0 auto 8px', color: 'var(--text-muted)', display: 'block' }} />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                    {paymentForm.screenshot ? paymentForm.screenshot.name : 'Choose a PNG or JPEG screenshot'}
                  </span>
                </label>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" disabled={applying} onClick={() => setPaymentOpen(false)}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={applying || !paymentForm.transactionId.trim() || !paymentForm.screenshot}
                  onClick={handlePaidApply}>
                  {applying ? <InlineLoader /> : 'Submit Application & Payment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </Modal>
      <SiteFooter />
    </div>
  );
}
