import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { formatDateTime } from '../../utils/formatters';

export default function NotificationCenter() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const load = () => api.get('/v1/notifications').then(response => setItems(response.data.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const unread = items.filter(item => !item.isRead).length;
  const read = async item => {
    if (!item.isRead) await api.patch(`/v1/notifications/${item.id}/read`).catch(() => {});
    setItems(current => current.map(value => value.id === item.id ? { ...value, isRead: true } : value));
    setOpen(false);
  };
  const readAll = async () => {
    await api.patch('/v1/notifications/read-all');
    setItems(current => current.map(item => ({ ...item, isRead: true })));
  };
  return <div className="notification-center" ref={root}>
    <button className="btn-icon notification-trigger" aria-label={`${unread} unread notifications`} onClick={() => setOpen(value => !value)}>
      <Bell size={19} />{unread > 0 && <span>{unread > 9 ? '9+' : unread}</span>}
    </button>
    {open && <section className="notification-panel" aria-label="Notifications">
      <header><strong>Notifications</strong>{unread > 0 && <button onClick={readAll}><CheckCheck size={14} /> Mark all read</button>}</header>
      <div className="notification-list">{items.length ? items.map(item => {
        const content = <><strong>{item.title}</strong><p>{item.message}</p><time>{formatDateTime(item.createdAt)}</time></>;
        return item.link
          ? <Link key={item.id} className={item.isRead ? '' : 'unread'} to={item.link} onClick={() => read(item)}>{content}</Link>
          : <button key={item.id} className={item.isRead ? '' : 'unread'} onClick={() => read(item)}>{content}</button>;
      }) : <div className="notification-empty"><Bell size={24} /><p>You’re all caught up.</p></div>}</div>
    </section>}
  </div>;
}
