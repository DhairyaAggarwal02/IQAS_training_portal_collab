import { Calendar, Clock, GraduationCap, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import Badge from '../ui/Badge';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters';

const CATEGORY_LABELS = {
  GENERAL: 'General training',
  ASSESSOR: 'Assessor training',
  INDUCTION: 'Induction course',
};

export default function PublicProgrammeCard({ programme }) {
  const instructor = programme.trainers?.filter(Boolean).join(', ');
  const completed = programme.completed;
  const price = programme.category === 'GENERAL'
    ? `${formatCurrency(Number(programme.price) * 1.18)} incl. GST`
    : Number(programme.price) > 0 ? formatCurrency(programme.price) : 'Free';

  return <article className="training-card public-programme-card">
    {programme.imageUrl ? <img src={programme.imageUrl} alt="" className="training-card-img" loading="lazy" decoding="async" /> : <div className={`training-card-img-placeholder category-${programme.category.toLowerCase()}`}><GraduationCap size={42} aria-hidden="true" /></div>}
    <div className="training-card-body">
      <div className="training-card-meta">
        <span className={`programme-category-badge category-${programme.category.toLowerCase()}`}>{CATEGORY_LABELS[programme.category]}</span>
        <Badge value={completed ? 'COMPLETED' : programme.status} />
        {programme.mode && <Badge value={programme.mode} type="mode" />}
      </div>
      <h3 className="training-card-title">{programme.title}</h3>
      <p className="training-card-desc">{programme.description}</p>
      <div className="programme-card-details">
        {programme.startTime ? <>
          <span><Calendar size={13}/> {formatDate(programme.startTime, programme.timezone)} – {formatDate(programme.endTime, programme.timezone)}</span>
          <span><Clock size={13}/> {formatTime(programme.startTime, programme.timezone)} – {formatTime(programme.endTime, programme.timezone)}</span>
        </> : <span><Calendar size={13}/> Schedule to be announced</span>}
        {instructor && <span><Users size={13}/> {instructor}</span>}
      </div>
      <div className="training-card-footer">
        {!completed && <strong className="programme-card-price">{price}</strong>}
        <Link to={programme.href} className="btn btn-primary btn-sm">View details</Link>
      </div>
    </div>
  </article>;
}
