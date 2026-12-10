import { useEffect, useState } from 'react';
import { CalendarDays, Heart, MessageSquare, Newspaper } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import Navbar from '../../components/layout/Navbar';
import Loader from '../../components/ui/Loader';
import SiteFooter from '../../components/layout/SiteFooter';
import { formatDate } from '../../utils/formatters';

export default function BlogsPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/v1/blogs').then(response => setPosts(response.data.data)).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <Navbar />
      <main className="container blog-index">
        <div className="blog-page-heading">
          <div className="section-eyebrow"><Newspaper size={14} /> Knowledge Centre</div>
          <h1>Our <span className="gradient-text">Blog</span></h1>
          <p>Insights, standards, quality practices, and professional learning from IQAS.</p>
        </div>
        {loading ? <Loader /> : posts.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Newspaper size={30} /></div>
            <div className="empty-title">No blogs published yet</div>
          </div>
        ) : (
          <div className="blog-grid">
            {posts.map(post => (
              <article className="blog-card" key={post.id}>
                <Link to={`/blogs/${post.slug}`} className="blog-card-image-wrap">
                  {post.imageUrl
                    ? <img className="blog-card-image" src={post.imageUrl} alt="" loading="lazy" decoding="async" />
                    : <div className="blog-card-placeholder"><Newspaper size={38} /></div>}
                </Link>
                <div className="blog-card-body">
                  <Link to={`/blogs/${post.slug}`}><h2>{post.title}</h2></Link>
                  <p>{post.excerpt}</p>
                  <div className="blog-meta">
                    <span><CalendarDays size={15} /> {formatDate(post.publishedAt)}</span>
                    <span><Heart size={15} /> {post._count.likes}</span>
                    <span><MessageSquare size={15} /> {post._count.reviews}</span>
                  </div>
                  <Link to={`/blogs/${post.slug}`} className="blog-read-link">Read article →</Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
