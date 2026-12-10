import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Heart, MessageSquare } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import Navbar from '../../components/layout/Navbar';
import Loader, { InlineLoader } from '../../components/ui/Loader';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../utils/formatters';
import SiteFooter from '../../components/layout/SiteFooter';

const displayName = user => user?.accountType === 'ORGANISATION'
  ? user.organizationName
  : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

export default function BlogDetailPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const canInteract = ['USER', 'TRAINER'].includes(user?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get(`/v1/blogs/${slug}`);
      setPost(response.data.data);
      if (canInteract) {
        const status = await api.get(`/v1/blogs/${response.data.data.id}/like`);
        setLiked(status.data.data.liked);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load blog.');
    } finally {
      setLoading(false);
    }
  }, [slug, canInteract, toast]);

  useEffect(() => { load(); }, [load]);

  const toggleLike = async () => {
    if (!canInteract) {
      toast.info('Login as a user or trainer to like this article.');
      return;
    }
    const response = await api.post(`/v1/blogs/${post.id}/like`);
    setLiked(response.data.data.liked);
    setPost(previous => ({ ...previous, _count: { ...previous._count, likes: response.data.data.count } }));
  };

  const submitReview = async event => {
    event.preventDefault();
    if (!review.trim()) return;
    setSubmitting(true);
    try {
      await api.post(`/v1/blogs/${post.id}/reviews`, { content: review.trim() });
      setReview('');
      toast.success('Your review was submitted and will appear after Admin approval.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <><Navbar /><Loader fullPage /></>;
  if (!post) return <><Navbar /><div className="empty-state"><div className="empty-title">Blog not found</div></div></>;

  return (
    <div>
      <Navbar />
      <main className="container blog-detail">
        <Link to="/blogs" className="blog-read-link">← All blogs</Link>
        <article>
          <header className="blog-detail-header">
            <h1>{post.title}</h1>
            <div className="blog-meta">
              <span><CalendarDays size={16} /> {formatDate(post.publishedAt)}</span>
              <span>By IQAS</span>
            </div>
          </header>
          {post.imageUrl && (
            <img
              className="blog-hero-image"
              src={post.imageUrl}
              alt=""
              decoding="async"
              fetchPriority="high"
            />
          )}
          <div className="blog-article-content">
            {post.content.split(/\n+/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </div>
          <button className={`blog-like-button ${liked ? 'is-liked' : ''}`} onClick={toggleLike}>
            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            {liked ? 'Liked' : 'Like'} ({post._count.likes})
          </button>
        </article>

        <section className="blog-reviews">
          <h2><MessageSquare size={21} /> Reviews</h2>
          {post.reviews.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No published reviews yet.</p>
          ) : post.reviews.map(item => (
            <div className="blog-review" key={item.id}>
              <strong>{displayName(item.user)}</strong>
              <span>{formatDate(item.createdAt)}</span>
              <p>{item.content}</p>
            </div>
          ))}
        </section>

        <section className="blog-review-form">
          <h2>Leave a Review</h2>
          {canInteract ? (
            <form onSubmit={submitReview}>
              <div className="review-identity">{displayName(user)} · {user.email}</div>
              <textarea className="form-input" value={review} onChange={event => setReview(event.target.value)}
                maxLength={2000} required placeholder="Share your thoughts about this article…" />
              <button className="btn btn-primary" disabled={submitting || review.trim().length < 3}>
                {submitting ? <InlineLoader /> : 'Submit for Review'}
              </button>
              <small>Your review remains private until an Admin approves it.</small>
            </form>
          ) : (
            <p><Link to="/login">Login as a user or trainer</Link> to leave a review.</p>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
