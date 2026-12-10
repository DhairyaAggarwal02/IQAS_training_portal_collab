import { useCallback, useState } from 'react';
import Modal from './Modal';

export default function useActionDialog() {
  const [dialog, setDialog] = useState(null);

  const requestAction = useCallback(options => new Promise(resolve => {
    const values = Object.fromEntries((options.fields || []).map(field => [field.name, field.defaultValue ?? '']));
    setDialog({ ...options, values, resolve });
  }), []);

  const close = value => {
    dialog?.resolve(value);
    setDialog(null);
  };

  const actionDialog = <Modal open={Boolean(dialog)} onClose={() => close(null)} title={dialog?.title || 'Confirm action'} closeOnBackdrop={false}>
    {dialog && <form onSubmit={event => { event.preventDefault(); close(dialog.values); }}>
      <div className="modal-body">
        {dialog.message && <p className="text-muted">{dialog.message}</p>}
        {(dialog.fields || []).map(field => <label className="form-group" key={field.name}>
          <span className="form-label">{field.label}{field.required ? ' *' : ''}</span>
          {field.type === 'select' ? <select className="form-input" required={field.required} value={dialog.values[field.name]} onChange={event => setDialog(current => ({ ...current, values: { ...current.values, [field.name]: event.target.value } }))}>
            <option value="">Choose an option</option>
            {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select> : field.type === 'textarea' ? <textarea className="form-input" required={field.required} maxLength={field.maxLength || 1000} autoFocus value={dialog.values[field.name]} onChange={event => setDialog(current => ({ ...current, values: { ...current.values, [field.name]: event.target.value } }))} /> : <input className="form-input" type={field.type || 'text'} min={field.min} max={field.max} step={field.step} required={field.required} autoFocus value={dialog.values[field.name]} onChange={event => setDialog(current => ({ ...current, values: { ...current.values, [field.name]: event.target.value } }))} />}
        </label>)}
      </div>
      <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => close(null)}>Cancel</button><button className={dialog.danger ? 'btn btn-danger' : 'btn btn-primary'}>{dialog.confirmLabel || 'Continue'}</button></div>
    </form>}
  </Modal>;

  return { requestAction, actionDialog };
}
