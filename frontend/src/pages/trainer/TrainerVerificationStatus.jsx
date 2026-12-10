import { Clock3, FileWarning, ShieldX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useState } from 'react';
import api from '../../api/axios';
import { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';

const copy = {
  PENDING_REVIEW: {
    icon: <Clock3 size={44} color="var(--amber)" />,
    title: 'Verification under review',
    text: 'Your trainer information has been submitted. An administrator must approve it before you can receive or accept teaching assignments.',
  },
  CHANGES_REQUESTED: {
    icon: <FileWarning size={44} color="var(--amber)" />,
    title: 'Changes requested',
    text: 'An administrator has requested corrections to your verification submission. Open the correction form below, update the information, and resubmit it.',
  },
  REJECTED: {
    icon: <ShieldX size={44} color="var(--danger)" />,
    title: 'Verification not approved',
    text: 'Your trainer verification was not approved. Contact an administrator if you need further details.',
  },
};

export default function TrainerVerificationStatus() {
  const { user, login } = useAuth();
  const [checking, setChecking] = useState(false);
  const [openingCorrection, setOpeningCorrection] = useState(false);
  const toast = useToast();
  const state = copy[user?.trainerVerificationStatus] || {
    icon: <Clock3 size={44} color="var(--text-muted)" />,
    title: 'Complete trainer verification',
    text: 'Your trainer account cannot receive assignments until the verification form has been submitted and approved.',
  };
  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 600, textAlign: 'center' }}>
        {state.icon}<h1 style={{ marginTop: 16 }}>{state.title}</h1>
        <p className="auth-subtitle">{state.text}</p>
        {user?.trainerProfile?.reviewReason && (
          <div className="card" style={{ textAlign: 'left', marginBottom: 16 }}>
            <strong>Administrator’s note</strong>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)' }}>{user.trainerProfile.reviewReason}</p>
          </div>
        )}
        {user?.trainerVerificationStatus === 'CHANGES_REQUESTED' && (
          <button className="btn btn-primary" disabled={openingCorrection} onClick={async () => {
            setOpeningCorrection(true);
            try {
              const response = await api.post('/v1/trainer-onboarding/me/correction-invitation');
              window.location.assign(response.data.data.invitationUrl);
            } catch (error) {
              toast.error(error.response?.data?.message || 'Unable to open the correction form.');
              setOpeningCorrection(false);
            }
          }}>{openingCorrection ? <InlineLoader /> : 'Make requested changes'}</button>
        )}
        <button className="btn btn-secondary" disabled={checking} onClick={async () => {
          setChecking(true);
          try {
            const response = await api.get('/v1/users/me/profile');
            login(response.data.data);
            if (response.data.data.trainerVerificationStatus === 'VERIFIED') {
              toast.success('Your trainer account is verified.');
            } else {
              toast.info(`Current status: ${response.data.data.trainerVerificationStatus.replaceAll('_', ' ').toLowerCase()}.`);
            }
          } catch (error) {
            toast.error(error.response?.data?.message || 'Unable to check verification status.');
          } finally {
            setChecking(false);
          }
        }}>{checking ? <InlineLoader /> : 'Check verification status'}</button>
      </div>
    </div>
  );
}
