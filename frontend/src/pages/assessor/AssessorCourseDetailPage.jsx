import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Clock, GraduationCap, MapPin, UserRound } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../../components/layout/Navbar';
import SiteFooter from '../../components/layout/SiteFooter';
import Loader from '../../components/ui/Loader';
import Badge from '../../components/ui/Badge';
import api from '../../api/axios';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { assessorCourseRegistration, isAssessorCourseCompleted } from '../../utils/assessorCourse';

const TYPES = {
  TESTING_CALIBRATION: 'Testing & Calibration — ISO/IEC 17025',
  MEDICAL_TESTING: 'Medical Testing — ISO 15189',
  PROFICIENCY_TESTING_PROVIDER: 'Proficiency Testing Provider — ISO/IEC 17043',
  REFERENCE_MATERIAL_PRODUCER: 'Reference Material Producer — ISO 17034',
  INSPECTION_BODY: 'Inspection Body — ISO/IEC 17020',
};

export default function AssessorCourseDetailPage() {
  const { id } = useParams();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const signedIn = (() => { try { return Boolean(JSON.parse(localStorage.getItem('iqas_assessor') || 'null')?.id); } catch { return false; } })();

  useEffect(() => {
    api.get(`/assessor-programme/public/courses/${id}`)
      .then(response => setCourse(response.data.data))
      .catch(() => setCourse(null))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (course?.title) document.title = `${course.title} | IQAS`;
  }, [course?.title]);

  if (loading) return <><Navbar/><Loader/></>;
  if (!course) return <><Navbar/><main className="container public-detail-missing"><h1>Course not found</h1><p>This course is no longer publicly available.</p><Link className="btn btn-secondary" to="/assessor">Back to Assessor Programme</Link></main><SiteFooter/></>;

  const completed = isAssessorCourseCompleted(course);
  const availability = assessorCourseRegistration(course);
  const category = course.pathway === 'INDUCTION' ? 'Induction course' : 'Assessor training';
  const price = Number(course.price) > 0
    ? formatCurrency(course.price)
    : Number(course.priceUSD) > 0
      ? formatCurrency(course.priceUSD, 'USD')
      : 'Free';

  return <>
    <Navbar/>
    <main className="container assessor-course-detail-page">
      <Link to="/assessor" className="btn btn-secondary btn-sm assessor-course-back"><ArrowLeft size={15}/> Back to Assessor Programme</Link>
      <div className="assessor-course-detail-grid">
        <article className="assessor-course-detail-main">
          {course.imageUrl ? <img src={course.imageUrl} alt="" className="assessor-course-detail-image"/> : <div className={`assessor-course-detail-placeholder category-${course.pathway === 'INDUCTION' ? 'induction' : 'assessor'}`}><GraduationCap size={58}/></div>}
          <div className="assessor-course-detail-badges">
            <span className={`programme-category-badge category-${course.pathway === 'INDUCTION' ? 'induction' : 'assessor'}`}>{category}</span>
            <Badge value={completed ? 'COMPLETED' : course.registrationStatus}/>
            <Badge value={course.mode} type="mode"/>
          </div>
          <h1>{course.title}</h1>
          <p className="assessor-course-detail-standard">{TYPES[course.applicationType]}</p>
          <p className="assessor-course-detail-description">{course.description}</p>
        </article>

        <aside className="assessor-course-detail-sidebar">
          <div className="card">
            {!completed && <div className="assessor-course-detail-price">{price}{Number(course.price) > 0 && Number(course.priceUSD) > 0 && <small>International: {formatCurrency(course.priceUSD, 'USD')}</small>}</div>}
            <dl className="assessor-course-detail-facts">
              <div><dt><CalendarDays size={15}/> Starts</dt><dd>{course.startTime ? formatDateTime(course.startTime, course.timezone) : 'To be announced'}</dd></div>
              {course.endTime && <div><dt><Clock size={15}/> Ends</dt><dd>{formatDateTime(course.endTime, course.timezone)}</dd></div>}
              {course.location && <div><dt><MapPin size={15}/> Location</dt><dd>{course.location}</dd></div>}
              {course.trainer && <div><dt><UserRound size={15}/> Trainer</dt><dd>{course.trainer.firstName} {course.trainer.lastName}</dd></div>}
            </dl>
            {completed ? <p className="course-registration-closed">This course has been completed.</p> : availability.open ? <div className="assessor-course-detail-actions">
              <Link className="btn btn-primary w-full" to={signedIn ? `/assessor/dashboard?course=${course.id}` : '/assessor/login'}>{signedIn ? 'Open registration' : 'Sign in to register'}</Link>
              {!signedIn && <Link className="btn btn-secondary w-full" to={course.pathway === 'INDUCTION' ? '/assessor/register/induction' : '/assessor/register'}>Create an account</Link>}
            </div> : <p className="course-registration-closed">{availability.reason}</p>}
          </div>
        </aside>
      </div>
    </main>
    <SiteFooter/>
  </>;
}
