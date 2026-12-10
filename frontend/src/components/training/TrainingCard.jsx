import { Link } from 'react-router-dom';
import { Calendar, Clock, GraduationCap, Users } from 'lucide-react';
import Badge from '../ui/Badge';
import { formatDate, formatTime, formatCurrency } from '../../utils/formatters';

export default function TrainingCard({ training, showApply = false }) {
  const isCompletedTraining = training.status === 'COMPLETED'
    || (training.endTime && new Date(training.endTime).getTime() < Date.now());
  const hasAssignedTrainers = Boolean(training.trainerAssignments?.length);

  return (
    <div className="training-card">
      {training.imageUrl ? (
        <img
          src={training.imageUrl}
          alt={training.title}
          className="training-card-img"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="training-card-img-placeholder">
          <GraduationCap size={42} aria-hidden="true" />
        </div>
      )}
      <div className="training-card-body">
        <div className="training-card-meta">
          <Badge value={training.mode} type="mode" />
          <Badge value={training.status} />
        </div>
        <h3 className="training-card-title">{training.title}</h3>
        <p className="training-card-desc">{training.description}</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={13} /> {formatDate(training.startTime, training.timezone)} – {formatDate(training.endTime, training.timezone)}
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={13} /> {formatTime(training.startTime, training.timezone)} – {formatTime(training.endTime, training.timezone)}
          </span>
          {hasAssignedTrainers && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={13} /> {training.trainerAssignments
                .map(item => `${item.trainer.firstName} ${item.trainer.lastName}`).join(', ')}
            </span>
          )}
        </div>

        <div className="training-card-footer">
          {!isCompletedTraining && (
            <div>
              <div className="training-card-price">{formatCurrency(Number(training.price) * 1.18)}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>including 18% GST</div>
              {Number(training.priceUSD) > 0 && <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                International: {formatCurrency(training.priceUSD, 'USD')}
              </div>}
            </div>
          )}
          {showApply && (
            <Link to={`/trainings/${training.id}`} className="btn btn-primary btn-sm">View Details</Link>
          )}
        </div>
      </div>
    </div>
  );
}
