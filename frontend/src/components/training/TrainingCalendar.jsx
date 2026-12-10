import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  calendarBounds,
  calendarCells,
  clampMonth,
  compareMonths,
  dateKeyForEvent,
  eventTimeLabel,
  monthKey,
  monthLabel,
  shiftMonth,
} from '../../utils/trainingCalendar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CATEGORY_LABELS = {
  GENERAL: 'General training',
  ASSESSOR: 'Assessor training',
  INDUCTION: 'Induction course',
};

export default function TrainingCalendar({ events }) {
  const bounds = useMemo(() => calendarBounds(events), [events]);
  const [visibleMonth, setVisibleMonth] = useState(bounds.current);
  const cells = useMemo(() => calendarCells(visibleMonth), [visibleMonth]);
  const todayKey = new Date().toLocaleDateString('en-CA');

  const eventsByDay = useMemo(() => {
    const grouped = new Map();
    for (const event of events) {
      const key = dateKeyForEvent(event);
      if (!key) continue;
      grouped.set(key, [...(grouped.get(key) || []), event]);
    }
    for (const dayEvents of grouped.values()) {
      dayEvents.sort((first, second) => new Date(first.startTime) - new Date(second.startTime));
    }
    return grouped;
  }, [events]);

  const eventMonths = useMemo(() => [...new Set(events.map(event => {
    const key = dateKeyForEvent(event);
    return key?.slice(0, 7);
  }).filter(Boolean))].sort(), [events]);
  const visibleKey = monthKey(visibleMonth);
  const monthEvents = events.filter(event => dateKeyForEvent(event)?.startsWith(visibleKey));
  const previousDisabled = compareMonths(visibleMonth, bounds.minimum) <= 0;
  const nextDisabled = compareMonths(visibleMonth, bounds.maximum) >= 0;

  const move = amount => setVisibleMonth(current => clampMonth(shiftMonth(current, amount), bounds.minimum, bounds.maximum));
  const jumpToMonth = key => {
    const [year, month] = key.split('-').map(Number);
    setVisibleMonth({ year, month: month - 1 });
  };

  return <section className="training-calendar-shell" aria-labelledby="training-calendar-heading">
    <div className="training-calendar-intro">
      <div>
        <span className="section-eyebrow">Programme calendar</span>
        <h2 id="training-calendar-heading">Training dates at a glance</h2>
        <p>Choose a programme to open its full details. Dates are shown in each programme’s listed timezone.</p>
      </div>
      <div className="training-calendar-legend" aria-label="Programme colours">
        {Object.entries(CATEGORY_LABELS).map(([category, label]) => <span key={category}><i className={`calendar-dot category-${category.toLowerCase()}`}></i>{label}</span>)}
      </div>
    </div>

    <div className="training-calendar-toolbar">
      <div className="calendar-nav-buttons">
        <button type="button" className="calendar-icon-button" onClick={() => move(-1)} disabled={previousDisabled} aria-label="Previous month"><ChevronLeft size={19}/></button>
        <button type="button" className="calendar-today-button" onClick={() => setVisibleMonth(clampMonth(bounds.current, bounds.minimum, bounds.maximum))}>Today</button>
        <button type="button" className="calendar-icon-button" onClick={() => move(1)} disabled={nextDisabled} aria-label="Next month"><ChevronRight size={19}/></button>
      </div>
      <div className="calendar-month-heading">
        <strong>{monthLabel(visibleMonth)}</strong>
        <span>{monthEvents.length} programme{monthEvents.length === 1 ? '' : 's'}</span>
      </div>
      {eventMonths.length > 0 && <label className="calendar-jump">
        <span>Jump to</span>
        <select value={eventMonths.includes(visibleKey) ? visibleKey : ''} onChange={event => jumpToMonth(event.target.value)}>
          <option value="" disabled>Choose month</option>
          {eventMonths.map(key => {
            const [year, month] = key.split('-').map(Number);
            return <option value={key} key={key}>{monthLabel({ year, month: month - 1 })}</option>;
          })}
        </select>
      </label>}
    </div>

    <div className="training-calendar-grid" role="grid" aria-label={monthLabel(visibleMonth)}>
      {WEEKDAYS.map(day => <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>)}
      {cells.map(cell => {
        const dayEvents = eventsByDay.get(cell.key) || [];
        return <div className={`calendar-day${cell.inMonth ? '' : ' outside-month'}${cell.key === todayKey ? ' today' : ''}`} role="gridcell" key={cell.key} aria-label={`${cell.key}, ${dayEvents.length} programmes`}>
          <time dateTime={cell.key}>{cell.day}</time>
          <div className="calendar-day-events">
            {dayEvents.map(event => <Link
              to={event.href}
              className={`calendar-event category-${event.category.toLowerCase()}${event.completed ? ' completed' : ''}`}
              key={event.key}
              title={`${eventTimeLabel(event)} — ${event.title}`}
            >
              <span>{eventTimeLabel(event)}</span>
              <strong>{event.title}</strong>
            </Link>)}
          </div>
        </div>;
      })}
    </div>

    {monthEvents.length === 0 && <div className="calendar-empty-month"><CalendarDays size={22}/><span>No programmes are scheduled in {monthLabel(visibleMonth)}.</span></div>}

    <div className="training-calendar-agenda" aria-label={`${monthLabel(visibleMonth)} programme list`}>
      {monthEvents.length === 0 ? <div className="calendar-empty-month"><CalendarDays size={22}/><span>No programmes are scheduled in this month.</span></div> : monthEvents
        .sort((first, second) => new Date(first.startTime) - new Date(second.startTime))
        .map(event => <Link className="calendar-agenda-item" to={event.href} key={event.key}>
          <time>{new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', timeZone: event.timezone || 'UTC' }).format(new Date(event.startTime))}</time>
          <i className={`calendar-dot category-${event.category.toLowerCase()}`}></i>
          <div><strong>{event.title}</strong><span>{eventTimeLabel(event)} · {CATEGORY_LABELS[event.category]}</span></div>
          <ChevronRight size={17}/>
        </Link>)}
    </div>

    <p className="calendar-range-note">Calendar available from {monthLabel(bounds.minimum)} through {monthLabel(bounds.maximum)}.</p>
  </section>;
}
