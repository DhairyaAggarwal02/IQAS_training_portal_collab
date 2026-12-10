import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  GraduationCap,
  UserPlus,
} from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import SiteFooter from '../../components/layout/SiteFooter';
import api from '../../api/axios';
import { assessorCourseRegistration, formatAssessorCourseDate } from '../../utils/assessorCourse';

const TYPES = {
  TESTING_CALIBRATION: 'Testing & Calibration — ISO/IEC 17025',
  MEDICAL_TESTING: 'Medical Testing — ISO 15189',
  PROFICIENCY_TESTING_PROVIDER: 'Proficiency Testing Provider (PTP) — ISO/IEC 17043',
  REFERENCE_MATERIAL_PRODUCER: 'Reference Material Producers (RMP) — ISO 17034',
  INSPECTION_BODY: 'Inspection Bodies (IB) — ISO/IEC 17020',
};
const human = value => String(value || '').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, character => character.toUpperCase());
const priceLabel = course => Number(course.price) > 0
  ? `₹${Number(course.price).toLocaleString('en-IN')}`
  : Number(course.priceUSD) > 0
    ? `$${Number(course.priceUSD).toFixed(2)}`
    : 'Free';

export default function AssessorPortal() {
  const signedIn = (() => { try { return Boolean(JSON.parse(localStorage.getItem('iqas_assessor') || 'null')?.id); } catch { return false; } })();
  const [courses, setCourses] = useState([]);
  const [courseView, setCourseView] = useState('UPCOMING');
  useEffect(() => {
    api.get('/assessor-programme/public/courses')
      .then(response => setCourses(response.data.data))
      .catch(() => setCourses([]));
  }, []);
  const visibleCourses = courses.filter(course => courseView === 'PAST' ? course.scheduleState === 'COMPLETED' : course.scheduleState !== 'COMPLETED');

  return <>
    <Navbar />
    <main className="assessor-public-page">
      <section className="assessor-public-hero assessor-public-hero-simple">
        <div className="assessor-public-hero-copy">
          <span className="assessor-public-eyebrow"><GraduationCap size={15} /> IQAS Assessor Programmes</span>
          <h1>Choose the assessor pathway that fits your experience.</h1>
          <p>New to assessment? Begin with Assessor Training. Already an experienced assessor? Follow the IQAS Induction route.</p>
          <div className="assessor-public-hero-actions">
            {signedIn
              ? <Link className="btn btn-primary" to="/assessor/dashboard"><BookOpen size={17}/> Open your dashboard</Link>
              : <a className="btn btn-primary" href="#programme-pathways">Choose your pathway <ArrowRight size={17}/></a>}
            <Link className="btn btn-secondary" to="/assessor/login">Sign in to your account</Link>
          </div>
        </div>
      </section>

      <section className="assessor-pathways" id="programme-pathways">
        <div className="assessor-public-section-heading">
          <div><span>Choose your route</span><h2>Which description fits you?</h2></div>
          <p>Select based on your current experience. You only need to read the pathway that applies to you.</p>
        </div>
        <div className="assessor-pathway-grid">
          <article className="assessor-pathway-card pathway-training">
            <div className="assessor-pathway-top"><span className="assessor-pathway-icon"><UserPlus size={25} /></span><span className="assessor-pathway-number">01</span></div>
            <span className="assessor-pathway-label">I am new to assessment</span>
            <h3>Assessor Training</h3>
            <p>Build the knowledge and practical foundation required to work toward becoming an IQAS assessor.</p>
            <Link className="assessor-pathway-link" to="/assessor/register">Apply for assessor training <ArrowRight size={17} /></Link>
          </article>
          <article className="assessor-pathway-card pathway-induction">
            <div className="assessor-pathway-top"><span className="assessor-pathway-icon"><GraduationCap size={25} /></span><span className="assessor-pathway-number">02</span></div>
            <span className="assessor-pathway-label">I am already an experienced assessor</span>
            <h3>Induction Programme</h3>
            <p>Learn IQAS-specific processes before joining its assessor network as an experienced external assessor.</p>
            <Link className="assessor-pathway-link" to="/assessor/induction">View the induction route <ArrowRight size={17} /></Link>
          </article>
        </div>
      </section>

      <section className="assessor-public-courses">
        <div className="assessor-public-section-heading assessor-course-heading">
          <div><span>Current opportunities</span><h2>Assessor and induction courses</h2></div>
          <p>Published courses are visible here. Sign in through the matching programme to register.</p>
        </div>
        <div className="assessor-subtabs assessor-public-course-tabs"><button className={courseView === 'UPCOMING' ? 'active' : ''} onClick={() => setCourseView('UPCOMING')}>Upcoming courses</button><button className={courseView === 'PAST' ? 'active' : ''} onClick={() => setCourseView('PAST')}>Past courses</button></div>
        {visibleCourses.length === 0 ? <div className="assessor-course-empty">
          <span><CalendarDays size={30} /></span>
          <h3>New course dates are coming soon</h3>
          <p>There are no published assessor programme courses right now. You can still create an account and complete your programme application.</p>
          <div><Link className="btn btn-primary btn-sm" to="/assessor/register">Start an application</Link><Link className="btn btn-secondary btn-sm" to="/assessor/login">Sign in</Link></div>
        </div> : <div className="assessor-course-grid">{visibleCourses.map(course => {
          const availability = assessorCourseRegistration(course);
          return <article className="assessor-public-course-card" key={course.id}>
          {course.imageUrl ? <img src={course.imageUrl} alt="" /> : <div className="assessor-course-placeholder"><GraduationCap size={36} /></div>}
          <div className="assessor-public-course-body">
            <div className="assessor-course-badges"><span>{human(course.pathway)}</span><span>{human(course.registrationStatus)}</span></div>
            <h3>{course.title}</h3><p>{course.description}</p>
            <div className="assessor-course-meta"><span>{TYPES[course.applicationType]}</span><strong>{priceLabel(course)}{Number(course.price) > 0 && Number(course.priceUSD) > 0 && ` / $${Number(course.priceUSD).toFixed(2)}`}</strong><span>{course.scheduleType === 'TO_BE_ANNOUNCED' ? 'Schedule to be announced' : formatAssessorCourseDate(course)}</span>{course.trainer && <span>Instructor: {course.trainer.firstName} {course.trainer.lastName}</span>}</div>
            <div className="assessor-course-actions"><Link className="btn btn-secondary btn-sm" to={`/assessor/courses/${course.id}`}>View details</Link>{availability.open && <Link className="btn btn-primary btn-sm" to={signedIn?`/assessor/dashboard?course=${course.id}`:'/assessor/login'}>{signedIn?'Registration & payment':'Login to register'}</Link>}{!availability.open && course.scheduleState !== 'COMPLETED' && <span className="text-muted">{availability.reason}</span>}</div>
          </div>
        </article>})}</div>}
      </section>

    </main>
    <SiteFooter />
  </>;
}
