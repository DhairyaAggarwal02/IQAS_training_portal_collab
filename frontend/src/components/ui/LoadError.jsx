export default function LoadError({ message = 'This information could not be loaded.', onRetry }) {
  return <div className="card load-error" role="alert"><p>{message}</p>{onRetry && <button type="button" className="btn btn-secondary" onClick={onRetry}>Try again</button>}</div>;
}
