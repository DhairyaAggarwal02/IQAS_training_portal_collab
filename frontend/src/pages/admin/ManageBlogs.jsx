import { useCallback, useEffect, useState } from 'react';
import { Check, Edit2, Eye, EyeOff, FilePlus2, MessageSquare, Trash2, X } from 'lucide-react';
import api from '../../api/axios';
import Badge from '../../components/ui/Badge';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { formatDate, formatDateTime } from '../../utils/formatters';

const EMPTY = {
  title: '', excerpt: '', content: '', imageUrl: '',
  isPublished: true, publishedAt: '',
};
const localDateTime = value => {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};
const accountName = user => user?.accountType === 'ORGANISATION'
  ? user.organizationName
  : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

export default function ManageBlogs() {
  const [posts, setPosts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewLoadError, setReviewLoadError] = useState('');
  const [reviewFilter, setReviewFilter] = useState('PENDING');
  const [section, setSection] = useState('posts');
  const [modal, setModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setReviewLoadError('');
    const [postResult, reviewResult] = await Promise.allSettled([
      api.get('/v1/blogs/admin'),
      api.get('/v1/blogs/admin/reviews'),
    ]);
    if (postResult.status === 'fulfilled') {
      setPosts(postResult.value.data.data);
    } else {
      toast.error(postResult.reason.response?.data?.message || 'Unable to load blogs.');
    }
    if (reviewResult.status === 'fulfilled') {
      setReviews(reviewResult.value.data.data);
    } else {
      setReviewLoadError(
        reviewResult.reason.response?.data?.message
        || 'Unable to load reader reviews. Restart the backend and try again.'
      );
    }
    setLoading(false);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setForm({ ...EMPTY, publishedAt: localDateTime(new Date()) });
    setModal('create');
  };
  const openEdit = post => {
    setForm({
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
      imageUrl: post.imageUrl || '',
      isPublished: post.isPublished,
      publishedAt: localDateTime(post.publishedAt),
    });
    setModal(post);
  };
  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null,
      };
      if (modal === 'create') await api.post('/v1/blogs', payload);
      else await api.patch(`/v1/blogs/${modal.id}`, payload);
      toast.success(modal === 'create' ? 'Blog created.' : 'Blog updated.');
      setModal(null);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to save blog.');
    } finally {
      setSaving(false);
    }
  };
  const moderate = async (review, status) => {
    try {
      await api.patch(`/v1/blogs/reviews/${review.id}`, { status });
      const messages = {
        APPROVED: 'Review is now public.',
        REJECTED: 'Review rejected and kept private.',
        PENDING: 'Review unpublished and returned to pending.',
      };
      toast.success(messages[status]);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to moderate review.');
    }
  };
  const deleteBlog = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/v1/blogs/${deleteTarget.id}`);
      toast.success('Blog deleted.');
      setDeleteTarget(null);
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to delete blog.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <Loader />;
  const pending = reviews.filter(review => review.status === 'PENDING').length;
  const reviewCounts = {
    PENDING: pending,
    APPROVED: reviews.filter(review => review.status === 'APPROVED').length,
    REJECTED: reviews.filter(review => review.status === 'REJECTED').length,
  };
  const visibleReviews = reviews.filter(review => review.status === reviewFilter);
  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="page-title">Blogs</h1>
          <p className="page-subtitle">Create articles and decide which reader reviews become public.</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><FilePlus2 size={16} /> Create Blog</button>
      </div>
      <div className="tabs" style={{ marginBottom: 20 }}>
        <button className={`tab ${section === 'posts' ? 'active' : ''}`} onClick={() => setSection('posts')}>Posts ({posts.length})</button>
        <button className={`tab ${section === 'reviews' ? 'active' : ''}`} onClick={() => setSection('reviews')}>Reviews ({pending} pending)</button>
      </div>

      {section === 'posts' ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Blog</th><th>Publication date</th><th>Status</th><th>Engagement</th><th>Actions</th></tr></thead>
            <tbody>{posts.map(post => (
              <tr key={post.id}>
                <td><strong>{post.title}</strong><div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 4 }}>{post.excerpt}</div></td>
                <td>{post.publishedAt ? formatDate(post.publishedAt) : 'Not scheduled'}</td>
                <td><Badge value={post.isPublished ? 'PUBLISHED' : 'DRAFT'} /></td>
                <td>{post._count.likes} likes · {post._count.reviews} reviews</td>
                <td><div style={{ display: 'flex', gap: 6 }}>
                  {post.isPublished && <a className="btn-icon" href={`/blogs/${post.slug}`} target="_blank" rel="noreferrer" title="View"><Eye size={14} /></a>}
                  <button className="btn-icon" title="Edit" onClick={() => openEdit(post)}><Edit2 size={14} /></button>
                  <button className="btn-icon" title="Delete" aria-label={`Delete ${post.title}`} onClick={() => setDeleteTarget(post)}><Trash2 size={14} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <>
        <div className="application-status-grid" role="tablist" aria-label="Review moderation status">
          {[
            ['PENDING', 'Pending', 'var(--amber)'],
            ['APPROVED', 'Visible', 'var(--emerald)'],
            ['REJECTED', 'Rejected', 'var(--rose)'],
          ].map(([status, label, color]) => (
            <button key={status} type="button" role="tab" aria-selected={reviewFilter === status}
              className="card" onClick={() => setReviewFilter(status)}
              style={{ cursor: 'pointer', textAlign: 'left', borderColor: reviewFilter === status ? color : 'var(--border)' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '.75rem', textTransform: 'uppercase' }}>{label}</div>
              <div style={{ color, fontSize: '1.6rem', fontWeight: 800, marginTop: 4 }}>{reviewCounts[status]}</div>
            </button>
          ))}
        </div>
        {reviewLoadError ? (
          <div className="card" role="alert" style={{ borderColor: 'rgba(244,63,94,.4)', color: 'var(--rose)' }}>
            <strong>Reviews could not be loaded.</strong>
            <p style={{ marginTop: 6 }}>{reviewLoadError}</p>
            <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={load}>Try again</button>
          </div>
        ) : visibleReviews.length === 0 ? (
          <div className="empty-state">
            <MessageSquare size={36} />
            <div className="empty-title">No {reviewFilter.toLowerCase()} reviews</div>
          </div>
        ) : <div className="table-wrap">
          <table>
            <thead><tr><th>Reader</th><th>Blog</th><th>Review</th><th>Submitted</th><th>Status / Actions</th></tr></thead>
            <tbody>{visibleReviews.map(review => (
              <tr key={review.id}>
                <td><strong>{accountName(review.user)}</strong><div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{review.user.email}</div></td>
                <td>{review.blog.title}</td>
                <td style={{ maxWidth: 420 }}>{review.content}</td>
                <td>{formatDateTime(review.createdAt)}</td>
                <td>{review.status === 'PENDING' ? (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => moderate(review, 'APPROVED')}><Check size={13} /> Publish</button>
                    <button className="btn btn-danger btn-sm" onClick={() => moderate(review, 'REJECTED')}><X size={13} /> Reject</button>
                  </div>
                ) : review.status === 'APPROVED' ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Badge value={review.status} />
                    <button className="btn btn-secondary btn-sm" onClick={() => moderate(review, 'PENDING')}>
                      <EyeOff size={13} /> Unpublish
                    </button>
                  </div>
                ) : <Badge value={review.status} />}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
        </>
      )}

      <Modal open={!!modal} onClose={() => !saving && setModal(null)} title={modal === 'create' ? 'Create Blog' : 'Edit Blog'} size="lg">
        <div className="form-group"><label className="form-label">Blog title *</label><input className="form-input" value={form.title} maxLength={180} onChange={event => setForm(previous => ({ ...previous, title: event.target.value }))} /></div>
        <div className="form-group" style={{ marginTop: 14 }}><label className="form-label">Short summary *</label><textarea className="form-input" value={form.excerpt} maxLength={500} onChange={event => setForm(previous => ({ ...previous, excerpt: event.target.value }))} /></div>
        <div className="form-group" style={{ marginTop: 14 }}><label className="form-label">Article content *</label><textarea className="form-input" style={{ minHeight: 220 }} value={form.content} maxLength={50000} onChange={event => setForm(previous => ({ ...previous, content: event.target.value }))} /></div>
        <div className="form-group" style={{ marginTop: 14 }}><label className="form-label">Cover image URL</label><input className="form-input" type="url" value={form.imageUrl} onChange={event => setForm(previous => ({ ...previous, imageUrl: event.target.value }))} /></div>
        <div className="form-grid" style={{ marginTop: 14 }}>
          <div className="form-group"><label className="form-label">Publication date and time</label><input className="form-input" type="datetime-local" value={form.publishedAt} onChange={event => setForm(previous => ({ ...previous, publishedAt: event.target.value }))} /><small style={{ color: 'var(--text-muted)' }}>Past dates are allowed.</small></div>
          <label style={{ display: 'flex', gap: 9, alignItems: 'center' }}><input type="checkbox" checked={form.isPublished} onChange={event => setForm(previous => ({ ...previous, isPublished: event.target.checked }))} /> Publish this blog</label>
        </div>
        {form.imageUrl && <img src={form.imageUrl} alt="Cover preview" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 12, marginTop: 16 }} />}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !form.title.trim() || !form.excerpt.trim() || !form.content.trim()}>
            {saving ? <InlineLoader /> : 'Save Blog'}
          </button>
        </div>
      </Modal>
      <Modal open={!!deleteTarget} onClose={() => !deleting && setDeleteTarget(null)} title="Delete Blog">
        <p>
          Delete <strong>{deleteTarget?.title}</strong>? Its likes and reader reviews will also be
          permanently deleted. This action cannot be undone.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</button>
          <button className="btn btn-danger" onClick={deleteBlog} disabled={deleting}>
            {deleting ? <InlineLoader /> : <><Trash2 size={15} /> Delete Blog</>}
          </button>
        </div>
      </Modal>
    </div>
  );
}
