import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const META = {
  '/': ['IQAS Professional Learning', 'Professional training, assessor training, and induction programmes managed by IQAS.'],
  '/trainings': ['Training programmes | IQAS', 'Browse upcoming IQAS professional training programmes.'],
  '/assessor': ['Assessor programmes | IQAS', 'Explore IQAS assessor training and induction pathways.'],
  '/assessor/induction': ['Assessor induction | IQAS', 'IQAS induction for experienced assessors.'],
  '/blogs': ['Learning resources | IQAS', 'Read professional learning updates and resources from IQAS.'],
};

export default function PageMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const [title, description] = META[pathname]
      || (pathname.startsWith('/dashboard') ? ['My workspace | IQAS', 'Your secure IQAS learning workspace.'] : ['IQAS Professional Learning', 'Professional learning from IQAS.']);
    document.title = title;
    const set = (selector, attribute, value) => {
      const element = document.head.querySelector(selector);
      if (element) element.setAttribute(attribute, value);
    };
    set('meta[name="description"]', 'content', description);
    set('meta[property="og:title"]', 'content', title);
    set('meta[property="og:description"]', 'content', description);
    set('meta[property="og:url"]', 'content', window.location.href);
    set('link[rel="canonical"]', 'href', `${window.location.origin}${pathname}`);
  }, [pathname]);
  return null;
}
