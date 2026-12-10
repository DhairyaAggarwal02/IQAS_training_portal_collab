import { useEffect } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import {
  CreditCard,
  MessageSquare,
  ScrollText,
  Settings,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import ManagePayments from './ManagePayments';
import FeedbackManagement from './FeedbackManagement';
import PaymentSettings from './PaymentSettings';

const HUBS = {
  payments: {
    sections: [
      ['participant-payments', 'Participant payments', CreditCard, ManagePayments],
      ['payment-settings', 'Payment settings', Settings, PaymentSettings, true],
    ],
  },
  feedback: {
    sections: [
      ['forms', 'Feedback forms', MessageSquare, FeedbackManagement],
      ['responses', 'Responses & status', ScrollText, FeedbackManagement],
    ],
  },
};

export default function AdminWorkspaceHub({ hub }) {
  const definition = HUBS[hub];
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const sections = definition.sections.filter(section => !section[4] || user?.role === 'SUPER_ADMIN');
  const requested = searchParams.get('area');
  const active = sections.some(section => section[0] === requested) ? requested : sections[0][0];
  const current = sections.find(section => section[0] === active);
  const ActiveComponent = current[3];
  const trainingId = Number(searchParams.get('training')) || null;
  const componentProps = ActiveComponent === FeedbackManagement
    ? { initialTab: active, initialTrainingId: trainingId, embedded: true }
    : { initialTrainingId: trainingId, embedded: ActiveComponent === ManagePayments };

  useEffect(() => {
    if (requested === active) return;
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('area', active);
      return next;
    }, { replace: true });
  }, [active, requested, setSearchParams]);

  const chooseSection = section => {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('area', section);
      next.delete('section');
      next.delete('status');
      next.delete('training');
      return next;
    });
  };

  return (
    <div className="admin-hub-page">
      <header className="admin-hub-heading">
        <h1>{hub === 'payments' ? 'Participant Payments' : 'Feedback'}</h1>
        <p>{hub === 'payments' ? 'Review payments for general training participants and manage payment settings.' : 'Build reusable forms and review participant responses.'}</p>
      </header>
      <nav className="admin-hub-tabs" aria-label="Page sections">
        {sections.map(([key, label, Icon]) => (
          <NavLink
            key={key}
            to={`?area=${key}`}
            className={key === active ? 'active' : ''}
            aria-current={key === active ? 'page' : undefined}
            onClick={event => { event.preventDefault(); chooseSection(key); }}
          >
            <Icon size={18} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <section className="admin-hub-content">
        <ActiveComponent key={`${hub}-${active}`} {...componentProps} />
      </section>
    </div>
  );
}
