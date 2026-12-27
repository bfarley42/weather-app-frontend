import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { calendarMonth } from '../utils/dayNavigation';
import './DayCalendar.css';

const months = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export default function DayCalendar({ selected, today, earliest, latest, onDismiss, onSelect }: {
  selected: string;
  today: string;
  earliest: string;
  latest: string;
  onDismiss: () => void;
  onSelect: (date: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState(selected.slice(0, 7));
  const firstMonth = earliest.slice(0, 7);
  const lastMonth = latest.slice(0, 7);
  const month = view < firstMonth ? firstMonth : view > lastMonth ? lastMonth : view;
  const [year, monthNumber] = month.split('-');
  const { days, previous, next, firstWeekday } = calendarMonth(month, latest, earliest);

  const firstYear = Number(firstMonth.slice(0, 4));
  const latestYear = Number(lastMonth.slice(0, 4));
  const years = useMemo(() => Array.from({ length: latestYear - firstYear + 1 }, (_, index) => {
    const value = String(latestYear - index).padStart(4, '0');
    return <option key={value}>{value}</option>;
  }), [firstYear, latestYear]);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="day-calendar" aria-label="Choose date" onCancel={onDismiss}
      onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}>
      <div className="calendar-body">
        <header>
          <strong>Choose date</strong>
          <button type="button" aria-label="Close calendar" onClick={onDismiss}><X size={18} /></button>
        </header>
        <div className="calendar-month">
          <button type="button" aria-label="Previous month" disabled={!previous}
            onClick={() => previous && setView(previous)}><ChevronLeft size={18} /></button>
          <select aria-label="Month" value={monthNumber} onChange={e => setView(year + '-' + e.target.value)}>
            {months.map((label, index) => {
              const value = String(index + 1).padStart(2, '0');
              return <option key={label} value={value} disabled={year + '-' + value < firstMonth || year + '-' + value > lastMonth}>{label}</option>;
            })}
          </select>
          <select aria-label="Year" value={year} onChange={e => setView(e.target.value + '-' + monthNumber)}>
            {years}
          </select>
          <button type="button" aria-label="Next month" disabled={!next}
            onClick={() => next && setView(next)}><ChevronRight size={18} /></button>
        </div>
        <div className="calendar-days">
          {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
          {days.map(({ date, disabled }, index) => (
            <button key={date} type="button" disabled={disabled}
              style={index === 0 ? { gridColumnStart: firstWeekday + 1 } : undefined}
              aria-label={months[Number(monthNumber) - 1] + ' ' + (index + 1) + ', ' + year}
              aria-current={date === today ? 'date' : undefined}
              aria-pressed={date === selected} onClick={() => onSelect(date)}>
              {index + 1}
            </button>
          ))}
        </div>
        <button type="button" className="calendar-today" onClick={() => onSelect(today)}>Return to Today</button>
      </div>
    </dialog>
  );
}
