import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, GraduationCap, LayoutGrid } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import Navbar from '../../components/layout/Navbar';
import SiteFooter from '../../components/layout/SiteFooter';
import Loader from '../../components/ui/Loader';
import DataToolbar from '../../components/ui/DataToolbar';
import TrainingCalendar from '../../components/training/TrainingCalendar';
import PublicProgrammeCard from '../../components/training/PublicProgrammeCard';
import api from '../../api/axios';

const categoryForCourse = course => course.pathway === 'INDUCTION' ? 'INDUCTION' : 'ASSESSOR';
const isCompleted = programme => programme.status === 'COMPLETED'
  || programme.scheduleState === 'COMPLETED'
  || (programme.endTime && new Date(programme.endTime).getTime() < Date.now());

const generalProgramme = training => ({
  ...training,
  key: `general-${training.id}`,
  category: 'GENERAL',
  href: `/trainings/${training.id}`,
  trainers: (training.trainerAssignments || []).map(item => item.trainer && `${item.trainer.firstName} ${item.trainer.lastName}`).filter(Boolean),
  completed: isCompleted(training),
});

const assessorProgramme = course => ({
  ...course,
  key: `assessor-${course.id}`,
  category: categoryForCourse(course),
  href: `/assessor/courses/${course.id}`,
  trainers: course.trainer ? [`${course.trainer.firstName} ${course.trainer.lastName}`] : [],
  completed: isCompleted(course),
});

export default function TrainingsPage() {
  const [programmes, setProgrammes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [mode, setMode] = useState('ALL');
  const [price, setPrice] = useState('ALL');
  const [registration, setRegistration] = useState('ALL');
  const [sort, setSort] = useState('DATE_ASC');
  const [searchParams] = useSearchParams();
  const layout = searchParams.get('layout') === 'calendar' ? 'calendar' : 'list';
  const view = searchParams.get('view') === 'past' ? 'past' : 'upcoming';

  useEffect(() => {
    Promise.allSettled([
      api.get('/v1/trainings'),
      api.get('/assessor-programme/public/courses'),
    ]).then(([trainingResult, assessorResult]) => {
      const trainings = trainingResult.status === 'fulfilled' ? trainingResult.value.data.data : [];
      const courses = assessorResult.status === 'fulfilled' ? assessorResult.value.data.data : [];
      setProgrammes([
        ...trainings.map(generalProgramme),
        ...courses.map(assessorProgramme),
      ]);
    }).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const now = Date.now();
    return programmes
      .filter(programme => view === 'past' ? programme.completed : !programme.completed)
      .filter(programme => !query
        || programme.title?.toLowerCase().includes(query)
        || programme.description?.toLowerCase().includes(query)
        || programme.trainers?.some(trainer => trainer.toLowerCase().includes(query)))
      .filter(programme => category === 'ALL' || programme.category === category)
      .filter(programme => mode === 'ALL' || programme.mode === mode)
      .filter(programme => price === 'ALL'
        || (price === 'FREE' ? Number(programme.price) === 0 : Number(programme.price) > 0))
      .filter(programme => {
        if (registration === 'ALL') return true;
        const deadline = programme.registrationDeadline ? new Date(programme.registrationDeadline).getTime() : null;
        const open = programme.category === 'GENERAL'
          ? deadline > now
          : programme.registrationStatus === 'OPEN';
        if (registration === 'OPEN') return open;
        return open && deadline && deadline <= now + 48 * 60 * 60 * 1000;
      })
      .sort((first, second) => {
        const firstDate = first.startTime ? new Date(first.startTime).getTime() : Number.POSITIVE_INFINITY;
        const secondDate = second.startTime ? new Date(second.startTime).getTime() : Number.POSITIVE_INFINITY;
        if (sort === 'DATE_DESC') return secondDate - firstDate;
        if (sort === 'DEADLINE') return new Date(first.registrationDeadline || 8640000000000000) - new Date(second.registrationDeadline || 8640000000000000);
        if (sort === 'PRICE_ASC') return Number(first.price) - Number(second.price);
        if (sort === 'PRICE_DESC') return Number(second.price) - Number(first.price);
        return firstDate - secondDate;
      });
  }, [programmes, search, category, mode, price, registration, sort, view]);

  const scheduledProgrammes = programmes.filter(programme => programme.startTime);

  return <div>
    <Navbar />
    <main className="container public-index-page training-schedule-page">
      <div className="public-page-heading training-schedule-heading">
        <div className="section-eyebrow">Explore</div>
        <h1>Training schedule</h1>
        <p>Find general training, Assessor Training, and Induction courses in one clear schedule.</p>
        <div className="public-view-switch training-layout-switch" aria-label="Choose schedule layout">
          <Link className={layout === 'list' ? 'active' : ''} to={`/trainings?view=${view}`}><LayoutGrid size={16}/> List</Link>
          <Link className={layout === 'calendar' ? 'active' : ''} to="/trainings?layout=calendar"><CalendarDays size={16}/> Calendar</Link>
        </div>
        {layout === 'list' && <div className="public-view-switch training-time-switch" aria-label="Choose programme timeframe">
          <Link className={view === 'upcoming' ? 'active' : ''} to="/trainings?view=upcoming">Upcoming</Link>
          <Link className={view === 'past' ? 'active' : ''} to="/trainings?view=past">Past archive</Link>
        </div>}
      </div>

      {loading ? <Loader /> : layout === 'calendar' ? <TrainingCalendar events={scheduledProgrammes} /> : <>
        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder="Search title, description, or trainer"
          sort={sort}
          onSortChange={setSort}
          sortOptions={[
            { value: 'DATE_ASC', label: 'Date: earliest first' },
            { value: 'DATE_DESC', label: 'Date: latest first' },
            { value: 'DEADLINE', label: 'Registration closing soon' },
            { value: 'PRICE_ASC', label: 'Price: low to high' },
            { value: 'PRICE_DESC', label: 'Price: high to low' },
          ]}
          onClear={() => {
            setSearch(''); setCategory('ALL'); setMode('ALL'); setPrice('ALL'); setRegistration('ALL'); setSort('DATE_ASC');
          }}
          resultCount={filtered.length}
          totalCount={programmes.filter(programme => view === 'past' ? programme.completed : !programme.completed).length}
        >
          <select className="form-input data-toolbar-select" value={category} onChange={event => setCategory(event.target.value)} aria-label="Filter by programme type">
            <option value="ALL">All programmes</option>
            <option value="GENERAL">General training</option>
            <option value="ASSESSOR">Assessor training</option>
            <option value="INDUCTION">Induction courses</option>
          </select>
          <select className="form-input data-toolbar-select" value={mode} onChange={event => setMode(event.target.value)} aria-label="Filter by mode">
            <option value="ALL">All modes</option>
            <option value="ONLINE">Online</option>
            <option value="OFFLINE">In person</option>
            <option value="HYBRID">Hybrid</option>
          </select>
          <select className="form-input data-toolbar-select" value={price} onChange={event => setPrice(event.target.value)} aria-label="Filter by price">
            <option value="ALL">Free and paid</option>
            <option value="FREE">Free</option>
            <option value="PAID">Paid</option>
          </select>
          {view === 'upcoming' && <select className="form-input data-toolbar-select" value={registration} onChange={event => setRegistration(event.target.value)} aria-label="Filter by registration">
            <option value="ALL">All registration</option>
            <option value="OPEN">Registration open</option>
            <option value="CLOSING">Closing within 48 hours</option>
          </select>}
        </DataToolbar>

        {filtered.length === 0 ? <div className="empty-state">
          <div className="empty-icon"><GraduationCap size={34}/></div>
          <div className="empty-title">No programmes found</div>
          <div className="empty-desc">Try adjusting your search or filters.</div>
        </div> : <>
          <div className="training-result-count">Showing {filtered.length} programme{filtered.length === 1 ? '' : 's'}</div>
          <div className="trainings-grid">{filtered.map(programme => <PublicProgrammeCard key={programme.key} programme={programme}/>)}</div>
        </>}
      </>}
    </main>
    <SiteFooter />
  </div>;
}
