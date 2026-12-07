import React, { useEffect, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Dumbbell, Plus, Trophy } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useAction, useData } from './api';
import { Alert, Button, dateLabel, dateShift, Dialog, Field, Heading, Load, minutes, titleCase } from './ui';
import { WarmUpSuggestions } from './warm-up.jsx';

export const measurements = [
  ['weight_kg', 'weight', 'Weight', 'kg'], ['waist_cm', 'waist', 'Waist', 'cm'],
  ['chest_cm', 'chest', 'Chest', 'cm'], ['arms_cm', 'arms', 'Arms', 'cm'],
];
const angles = ['FRONT', 'SIDE', 'BACK'];
const monthLabel = month => dateLabel(month + '-01', { month: 'long', year: 'numeric' });

export function Calendar() {
  const today = useData('/today');
  const [params, setParams] = useSearchParams();
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') || '') ? params.get('day') : today.data?.date;
  const [view, setView] = useState('');
  const [sheet, setSheet] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [measure, setMeasure] = useState(false);
  const [remove, setRemove] = useState(null);
  const [compare, setCompare] = useState(false);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 760px)').matches);
  const action = useAction();
  useEffect(() => {
    const media = matchMedia('(max-width: 760px)');
    const refresh = () => setMobile(media.matches);
    media.addEventListener('change', refresh);
    return () => media.removeEventListener('change', refresh);
  }, []);
  const month = view || selected?.slice(0, 7);
  const query = useData(month ? '/calendar?month=' + month : null);
  const details = useData(selected ? '/calendar/day?date=' + selected : null);

  function shift(by) {
    const [year, m] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, m + by - 1, 1, 12)).toISOString().slice(0, 10);
    setView(date.slice(0, 7));
  }
  function choose(date) {
    setParams({ day: date });
    if (mobile) setSheet(true);
  }
  function refresh() { query.reload(); details.reload(); }

  const content = selected && <DayDetails key={selected} date={selected} today={today.data?.date} query={details}
    onPhoto={setPhoto} onMeasure={() => setMeasure(true)} onRemove={setRemove} />;
  return <>
    <Heading title="Training Calendar" action={<Button onClick={() => { setSheet(false); setCompare(true); }}>Compare Check-ins</Button>}>Scheduled sessions, completed training and private check-ins.</Heading>
    <div className="split calendar-layout">
      <section className="panel">
        {month && <div className="row spread calendar-header">
          <Button aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={20} /></Button>
          <h2>{monthLabel(month)}</h2><Button aria-label="Next month" onClick={() => shift(1)}><ChevronRight size={20} /></Button>
        </div>}
        <Load query={query}>{data => <MonthGrid month={month} data={data} today={today.data?.date} selected={selected} onSelect={choose} />}</Load>
        <div className="row wrap calendar-legend small">
          <span><i className="dot scheduled" /> Scheduled</span><span><Dumbbell size={15} /> Workout</span>
          <span><Trophy size={15} /> PR</span><span><Camera size={15} /> Photo</span>
        </div>
        {mobile && selected && <Button onClick={() => setSheet(true)}>Open {dateLabel(selected, { month: 'short', day: 'numeric' })}</Button>}
      </section>
      {!mobile && content && <aside className="panel glass">{content}</aside>}
    </div>
    {mobile && sheet && !photo && !measure && !remove && <Dialog title="Session & Check-ins" onClose={() => setSheet(false)} sheet>{content}</Dialog>}
    {photo && <PhotoForm date={selected} photo={photo} onClose={() => setPhoto(null)} onSave={() => { setPhoto(null); refresh(); }} />}
    {measure && <MeasurementForm date={selected} onClose={() => setMeasure(false)} onSave={() => { setMeasure(false); refresh(); }} />}
    {remove && <Dialog title="Delete Check-in Photo?" sheet onClose={() => setRemove(null)}><p>This permanently deletes the photo.</p><Alert error={action.error} />
      <Button className="danger" busy={action.busy} onClick={() => action.run(async () => {
        await api('/photos/' + remove.id, { method: 'DELETE' }); setRemove(null); refresh();
      })}>Delete Photo</Button></Dialog>}
    {compare && <Compare date={selected} onClose={() => setCompare(false)} />}
  </>;
}

function MonthGrid({ month, data, today, selected, onSelect }) {
  const start = month + '-01';
  const offset = (new Date(start + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const [year, m] = month.split('-').map(Number);
  const total = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const dates = Array.from({ length: Math.ceil((total + offset) / 7) * 7 }, (_, i) => dateShift(start, i - offset));
  return <div className="calendar-grid">
    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div key={day} className="weekday">{day}</div>)}
    {dates.map(date => {
      if (!date.startsWith(month)) return <span key={date} aria-hidden="true" />;
      const scheduled = data.sessions.filter(row => row.scheduled_on === date).length;
      const workouts = data.workouts.filter(row => row.workout_day === date);
      const photos = data.photos.filter(row => row.taken_on === date).length;
      const prs = workouts.reduce((n, workout) => n + workout.records, 0);
      return <button key={date} className="calendar-day" aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected} aria-label={
        dateLabel(date) + ', ' + scheduled + ' scheduled, ' + workouts.length + ' workouts, ' + prs + ' personal records, ' + photos + ' photos'
      } onClick={() => onSelect(date)}>
        <time className="date-number" dateTime={date}>{Number(date.slice(-2))}</time><span className="markers" aria-hidden="true">
          {scheduled > 0 && <i className="dot scheduled" />}{workouts.length > 0 && <Dumbbell size={13} />}
          {prs > 0 && <Trophy size={13} />}{photos > 0 && <Camera size={13} />}
        </span>
      </button>;
    })}
  </div>;
}

function DayDetails({ date, today, query, onPhoto, onMeasure, onRemove }) {
  const navigate = useNavigate();
  const action = useAction();
  const calendarState = { calendarDay: date };
  function logWorkout() {
    action.run(async () => {
      const workout = await api('/workouts', { method: 'POST', body: { date } });
      navigate('/workouts/' + workout.id, { state: calendarState });
    });
  }

  return <>
    <h2>{dateLabel(date, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
    <Load query={query}>{data => <>
      {!data.sessions.length && !data.workouts.length && <>
        <p className="muted">No workouts for this date.</p>
        <Alert error={action.error} />
        {today && (date <= today ? <Button onClick={logWorkout} busy={action.busy}>Log a Workout</Button> :
          <Link className="button" to="/plan" state={calendarState}>Plan a Workout</Link>)}
      </>}
      <ul className="clean divider">
        {data.sessions.filter(row => row.state !== 'COMPLETED' && !data.workouts.some(workout => workout.id === row.workout_id))
          .map(row => <li key={'s' + row.id}><strong>{row.title}</strong><div className="muted small">{titleCase(row.state)} · {titleCase(row.context)} · {row.minutes} min</div>
            <Link className="small" state={calendarState} to={row.workout_id ? '/workouts/' + row.workout_id : '/plan'}>{row.workout_id ? 'Resume Workout' : 'View Plan'}</Link></li>)}
        {data.workouts.map(row => <li key={'w' + row.id}>
          <Link state={calendarState} to={'/workouts/' + row.id + (row.state === 'ACTIVE' ? '' : '/summary')}>{row.title}</Link>
          <div className="muted small">{row.sets} sets · {row.state === 'ACTIVE' ? 'In progress' : minutes(row.elapsed_seconds) + ' min'}{row.records > 0 && ' · ' + row.records + ' PRs'}</div>
          <WarmUpSuggestions slugs={row.exercise_slugs} />
        </li>)}
      </ul>
      <div className="row spread wrap"><h3>Measurements</h3><Button onClick={onMeasure}><Plus size={15} /> Add</Button></div>
      <MeasurementValues row={data.measurements[0]} />
      <div className="row spread wrap"><h3>Private Photos</h3><Button onClick={() => onPhoto({})}><Camera size={16} /> Add Photo</Button></div>
      {data.photos.length ? <div className="photo-grid">{data.photos.map(photo => <figure key={photo.id}>
        <img src={'/api/photos/' + photo.id + '/file'} alt={titleCase(photo.angle) + ' check-in on ' + date} loading="lazy" />
        <figcaption><strong>{titleCase(photo.angle)}</strong>{photo.notes && <p>{photo.notes}</p>}</figcaption>
        <div className="row wrap"><Button onClick={() => onPhoto(photo)}>Edit</Button><Button onClick={() => onRemove(photo)}>Delete</Button></div>
      </figure>)}</div> : <p className="muted">No photos for this date.</p>}
    </>}</Load>
  </>;
}

function MeasurementValues({ row }) {
  return row ? <dl className="details">{measurements.filter(([key]) => row[key] != null).map(([key, , label, unit]) => <React.Fragment key={key}><dt>{label}</dt><dd>{row[key]} {unit}</dd></React.Fragment>)}</dl> :
    <p className="muted">No measurements for this date.</p>;
}

export function MeasurementForm({ date, onClose, onSave }) {
  const action = useAction();
  return <Dialog title="Log Body Measurements" sheet onClose={onClose}>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.currentTarget));
      const body = { date: form.date };
      for (const [, name] of measurements) body[name] = form[name] ? Number(form[name]) : null;
      action.run(async () => { await api('/measurements', { method: 'POST', body }); onSave(); });
    }}><Alert error={action.error} /><Field label="Measurement date" type="date" name="date" required defaultValue={date} />
      <div className="form-grid">{measurements.map(([, name, label, unit]) =>
        <Field key={name} label={label + ' (' + unit + ')'} name={name} type="number" min="1" max={name === 'weight' ? 700 : 500} step=".01" />)}</div>
      <Button primary busy={action.busy}>Save Measurements</Button>
    </form>
  </Dialog>;
}

function PhotoForm({ date, photo, onClose, onSave }) {
  const action = useAction();
  return <Dialog title={photo.id ? 'Edit Private Photo' : 'Add Private Photo'} sheet onClose={onClose}>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const info = { date: fields.get('date'), angle: fields.get('angle'), notes: fields.get('notes') };
      action.run(async () => {
        if (photo.id) await api('/photos/' + photo.id, { method: 'PATCH', body: info });
        else {
          const body = new FormData();
          body.append('photo', new Blob([JSON.stringify(info)], { type: 'application/json' }));
          body.append('file', fields.get('file'));
          await api('/photos', { method: 'POST', body });
        }
        onSave();
      });
    }}><Alert error={action.error} />
      <Field label="Check-in date" type="date" name="date" required defaultValue={photo.taken_on || date} />
      <Field label="Photo angle"><select name="angle" defaultValue={photo.angle || 'FRONT'}>{angles.map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></Field>
      <Field label="Notes" name="notes" maxLength="500" defaultValue={photo.notes || ''} />
      {!photo.id && <Field label="Photo (JPEG, PNG or WebP)" type="file" name="file" accept="image/jpeg,image/png,image/webp" required />}
      <Button primary busy={action.busy}>Save Photo</Button>
    </form>
  </Dialog>;
}

function Compare({ date, onClose }) {
  const [range, setRange] = useState(null);
  const [angle, setAngle] = useState('FRONT');
  const query = useData(range ? '/calendar/compare?' + new URLSearchParams(range) : null);
  return <Dialog title="Two-Date Comparison" onClose={onClose} sheet>
    <form className="stack" onSubmit={event => { event.preventDefault(); setRange(Object.fromEntries(new FormData(event.currentTarget))); }}>
      <div className="form-grid"><Field label="First check-in date" name="first" type="date" defaultValue={date ? dateShift(date, -7) : ''} required />
        <Field label="Second check-in date" name="last" type="date" defaultValue={date} required /></div>
      <Button primary>Compare Dates</Button>
    </form>
    {range && <Load query={query}>{data => <>
      <div className="segmented">{angles.map(value => <Button key={value} aria-pressed={angle === value} onClick={() => setAngle(value)}>{titleCase(value)}</Button>)}</div>
      <div className="comparison">{['first', 'last'].map(key => {
        const photos = data[key].photos.filter(photo => photo.angle === angle);
        return <section key={key}><h3>{dateLabel(range[key])}</h3>
          {photos.length ? photos.map(photo => <figure key={photo.id}><img src={'/api/photos/' + photo.id + '/file'} alt={titleCase(angle) + ' check-in on ' + range[key]} />
            {photo.notes && <figcaption>{photo.notes}</figcaption>}</figure>) : <p className="muted">No {angle.toLowerCase()} photo.</p>}
          <MeasurementValues row={data[key].measurements[0]} />
        </section>;
      })}</div>
    </>}</Load>}
  </Dialog>;
}
