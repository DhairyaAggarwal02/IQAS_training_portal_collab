import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const openDialogs = [];
let originalOverflow = '';

export default function Modal({
  open,
  onClose,
  title,
  children,
  size = '',
  closeOnBackdrop = true,
  closeOnEscape = true,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocus = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    previousFocus.current = document.activeElement;
    if (!openDialogs.length) originalOverflow = document.body.style.overflow;
    openDialogs.push(titleId);
    document.body.style.overflow = 'hidden';
    if (dialogRef.current) dialogRef.current.parentElement.style.zIndex = String(1100 + openDialogs.length);
    dialogRef.current?.focus();
    const handler = (e) => {
      if (openDialogs.at(-1) !== titleId) return;
      if (e.key === 'Escape') {
        if (closeOnEscape) onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      const index = openDialogs.indexOf(titleId);
      if (index !== -1) openDialogs.splice(index, 1);
      if (!openDialogs.length) document.body.style.overflow = originalOverflow;
      previousFocus.current?.focus?.();
    };
  }, [open, closeOnEscape, titleId]);

  if (!open) return null;

  return createPortal(
    <div className="modal-overlay" onClick={closeOnBackdrop ? onClose : undefined}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex="-1"
        className={`modal ${size ? `modal-${size}` : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 id={titleId} className="modal-title">{title}</h3>
          {onClose && (
            <button type="button" className="btn-icon" aria-label="Close dialog" onClick={onClose}><X size={16} /></button>
          )}
        </div>
        {children}
      </div>
    </div>, document.body
  );
}
