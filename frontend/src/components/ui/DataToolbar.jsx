import { Search, X } from 'lucide-react';

export default function DataToolbar({
  search,
  onSearchChange,
  placeholder = 'Search…',
  children,
  sort,
  onSortChange,
  sortOptions = [],
  onClear,
  resultCount,
  totalCount,
}) {
  const filtered = Number.isFinite(resultCount) && Number.isFinite(totalCount);
  return (
    <div className="data-toolbar">
      <div className="data-toolbar-controls">
        <div className="data-toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            className="form-input"
            type="search"
            value={search}
            onChange={event => onSearchChange(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
          />
        </div>
        {children}
        {sortOptions.length > 0 && (
          <select
            className="form-input data-toolbar-select"
            value={sort}
            onChange={event => onSortChange(event.target.value)}
            aria-label="Sort results"
          >
            {sortOptions.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        )}
        {onClear && (
          <button className="btn btn-secondary btn-sm" type="button" onClick={onClear}>
            <X size={14} /> Clear
          </button>
        )}
      </div>
      {filtered && (
        <div className="data-toolbar-count" aria-live="polite">
          Showing {resultCount} of {totalCount}
        </div>
      )}
    </div>
  );
}
