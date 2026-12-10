export default function TrainingTitle({ training, className = '', showCancelledLabel = true }) {
  if (!training) return <span>—</span>;
  const cancelled = training.status === 'CANCELLED';
  return (
    <span className={`training-title-label ${cancelled ? 'is-cancelled' : ''} ${className}`.trim()}>
      <span>{training.title}</span>
      {cancelled && showCancelledLabel && <span className="training-cancelled-text">Cancelled</span>}
    </span>
  );
}
