import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, FileCheck2, ShieldCheck } from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import SiteFooter from '../../components/layout/SiteFooter';
import TrainingCard from '../../components/training/TrainingCard';
import api from '../../api/axios';

const assurances = [
  { icon: FileCheck2, label: 'Clear programme details' },
  { icon: ShieldCheck, label: 'Track applications and payments' },
  { icon: Award, label: 'Verifiable certificates' },
];

export default function LandingPage() {
  const [trainings, setTrainings] = useState([]);

  useEffect(() => {
    api.get('/v1/trainings')
      .then(response => setTrainings(response.data.data))
      .catch(() => setTrainings([]));
  }, []);

  const upcoming = useMemo(() => trainings
    .filter(training => ['UPCOMING', 'ONGOING'].includes(training.status))
    .sort((first, second) => new Date(first.startTime) - new Date(second.startTime))
    .slice(0, 3), [trainings]);

  return (
    <div className="public-shell">
      <Navbar />

      <main>
        <section className="landing-hero-wrap">
          <div className="container">
            <div className="landing-hero landing-hero-simple">
              <div className="landing-hero-copy">
                <span className="editorial-eyebrow">IQAS professional training</span>
                <h1>Find the right training for your next professional step.</h1>
                <p>Browse upcoming programmes, understand the details before applying, and manage your progress through one participant account.</p>
                <div className="landing-hero-actions">
                  <Link to="/trainings" className="btn btn-primary btn-lg">Browse upcoming training <ArrowRight size={18} /></Link>
                  <Link to="/register" className="btn btn-secondary btn-lg">Create participant account</Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="trust-band" aria-label="Training platform benefits">
          <div className="container trust-band-grid">
            {assurances.map(({ icon: Icon, label }) => <div key={label}><Icon size={19} /><span>{label}</span></div>)}
          </div>
        </section>

        <section className="public-section featured-training-section">
          <div className="container">
            <div className="compact-section-heading">
              <div><span>General training</span><h2>Upcoming programmes</h2></div>
              <Link to="/trainings">View all training <ArrowRight size={17} /></Link>
            </div>
            {upcoming.length ? (
              <div className="trainings-grid">
                {upcoming.map(training => <TrainingCard key={training.id} training={training} showApply />)}
              </div>
            ) : (
              <div className="compact-empty-state">
                <div><strong>New training dates are coming soon.</strong><span>You can still explore the catalogue and create your participant account.</span></div>
                <Link to="/trainings" className="btn btn-secondary">Explore training</Link>
              </div>
            )}
          </div>
        </section>

        <section className="pathway-signpost-section">
          <div className="container">
            <div className="pathway-signpost">
              <div><span className="editorial-kicker">A different professional route</span><h2>Looking for Assessor Training or Induction?</h2><p>Both pathways are organised together in the IQAS Assessor Programmes area.</p></div>
              <Link to="/assessor" className="btn btn-secondary">Visit Assessor Programmes <ArrowRight size={17} /></Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
