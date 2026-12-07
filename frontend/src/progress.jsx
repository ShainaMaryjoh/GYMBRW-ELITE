import React, { useState } from 'react';
import { Activity, CalendarCheck2, Clock3, Download, Dumbbell, Plus, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useData } from './api';
import { Button, dateLabel, dateShift, Dialog, Field, Heading, Load, minutes } from './ui';
import { MeasurementForm, measurements } from './calendar';

const ranges = { Week: 7, Month: 30, Year: 365 };
const highlightNames = { workouts: 'Most Workouts', records: 'Most PRs', consistency: 'Most Consistent Month' };
const longMonth = month => dateLabel(month, { month: 'long', year: 'numeric' });

export function Progress() {
  const today = useData('/today');
  const date = today.data?.date;
  const [range, setRange] = useState('Month');
  const [custom, setCustom] = useState(null);
  const [plot, setPlot] = useState('weight_kg');
  const [form, setForm] = useState(false);
  const [milestone, setMilestone] = useState('');
  const periods = date ? range === 'Custom' ? custom : { from: dateShift(date, 1 - ranges[range]), to: date } : null;
  const query = useData(periods ? '/analytics?' + new URLSearchParams(periods) : null);
  return <>
    <Heading title="Progress & Analytics" action={<Button primary onClick={() => setForm(true)}><Plus size={18} /> Log Measurements</Button>}>
      Track training consistency, strength and body measurements over time.
    </Heading>
    <section className="panel">
      <div className="row spread wrap"><h2>Body Measurements</h2><div className="segmented" aria-label="Progress range">
        {[...Object.keys(ranges), 'Custom'].map(value => <Button key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{value}</Button>)}
      </div></div>
      {range === 'Custom' && <form className="row wrap" onSubmit={event => { event.preventDefault(); setCustom(Object.fromEntries(new FormData(event.currentTarget))); }}>
        <Field label="From" name="from" type="date" defaultValue={custom?.from || (date && dateShift(date, -29))} required />
        <Field label="To" name="to" type="date" defaultValue={custom?.to || date} required /><Button>Apply Range</Button>
      </form>}
      {periods && <Load query={query}>{data => <>
        <div className="row spread wrap"><p className="muted">{dateLabel(data.from)} – {dateLabel(data.to)}</p>
          <Field label="Chart metric"><select value={plot} onChange={event => setPlot(event.target.value)}>
            {measurements.map(([key, , label]) => <option key={key} value={key}>{label}</option>)}</select></Field></div>
        <MeasurementChart data={data.measurements} metric={plot} />
        <div className="measurement-cards">{data.changes.map(change => <MeasurementChange key={change.metric} change={change} />)}</div>
      </>}</Load>}
    </section>
    {periods && <Load query={query}>{data => <>
      <section className="panel"><h2>Consistency & Streaks</h2>
        <div className="summary-hero plain">
          {[[Dumbbell, data.totals.workouts, 'Workouts'], [CalendarCheck2, data.totals.active_days, 'Active days'],
            [Clock3, minutes(data.totals.seconds), 'Training minutes'], [Trophy, data.totals.records, 'PRs']].map(([Icon, value, label]) =>
            <div key={label}><Icon size={22} /><strong>{value}</strong><span>{label}</span></div>)}
        </div>
        <p className="muted">Workout-day streak: {data.streaks.workout_days.current} current · {data.streaks.workout_days.longest} longest</p>
        <p className="muted">Weekly-goal streak: {data.streaks.weekly_goals.current} current · {data.streaks.weekly_goals.longest} longest</p>
        <h3>Workouts per Week</h3>
        <div className="workout-chart">{data.weekly.map(week => <div className="week-bar" key={week.week}>
          <span>{dateLabel(week.week, { month: 'short', day: 'numeric' })}</span>
          <meter min="0" max={Math.max(week.target, week.workouts)} value={week.workouts} aria-label={'Workouts for ' + week.week} />
          <span>{week.workouts}/{week.target}{week.workouts >= week.target && ' ✓'}</span>
        </div>)}</div>
      </section>
      <section className="panel"><h2>Strength Trends</h2><p className="muted small">Training sets compared at the same rep count for each exercise.</p>
        {data.strength.length ? <ul className="clean divider">{data.strength.map(item => <li key={item.name + item.reps}>
          <Link to={'/workouts/' + item.workout_id + '/summary'}>{item.name}</Link> · {item.reps} reps
          <div className="muted">{dateLabel(item.first_day)} · {item.first_weight} kg → {dateLabel(item.last_day)} · {item.last_weight} kg</div>
        </li>)}</ul> : <p className="muted">Log matching sets in two workouts to see a trend.</p>}
        <h3>Personal Records</h3>
        {data.records.length ? <ul className="clean divider">{data.records.map((pr, index) => <li className="row spread wrap" key={index}>
          <div><Link to={'/workouts/' + pr.workout_id + '/summary'}>{pr.name}</Link> · {pr.metric === 'DURATION' ? pr.duration_seconds + ' sec' : pr.weight_kg + ' kg × ' + pr.reps}
            <div className="muted small">{dateLabel(pr.achieved_on)}</div></div>
          <Button onClick={() => setMilestone(pr.name + ' · ' + (pr.metric === 'DURATION' ? pr.duration_seconds + ' sec' : pr.weight_kg + ' kg × ' + pr.reps))}>Preview Card</Button>
        </li>)}</ul> : <p className="muted">No records in this period.</p>}
      </section>
    </>}</Load>}
    {date && <Monthly date={date} onMilestone={setMilestone} />}
    {form && <MeasurementForm date={date} onClose={() => setForm(false)} onSave={() => { setForm(false); query.reload(); }} />}
    {milestone && <Milestone text={milestone} onClose={() => setMilestone('')} />}
  </>;
}

function MeasurementChange({ change }) {
  const [, , label, unit] = measurements.find(([key]) => key === change.metric);
  return <article className="panel measurement-card"><h3>{label}</h3>
    {change.count === 0 ? <p className="muted">No entries in this period.</p> : change.count === 1 ?
      <><strong>{change.first} {unit}</strong><p className="muted">{dateLabel(change.first_day)} · Baseline</p></> : <>
        <strong>{change.first} → {change.last} {unit}</strong>
        <p className="muted">{dateLabel(change.first_day, { month: 'short', day: 'numeric' })} to {dateLabel(change.last_day, { month: 'short', day: 'numeric' })}</p>
        <p>{change.delta === 0 ? 'No change' : (change.delta < 0 ? 'Down ' : 'Up ') + Math.abs(change.delta) + ' ' + unit}</p>
      </>}
  </article>;
}

function MeasurementChart({ data, metric }) {
  const values = data.filter(row => row[metric] != null);
  const [, , label, unit] = measurements.find(([key]) => key === metric);
  if (!values.length) return <p className="muted">No {label.toLowerCase()} entries for this range.</p>;
  const min = Math.min(...values.map(row => row[metric]));
  const max = Math.max(...values.map(row => row[metric]));
  const points = values.map((row, i) => [values.length === 1 ? 260 : 24 + 472 * i / (values.length - 1), max === min ? 76 : 122 - 96 * (row[metric] - min) / (max - min)]);
  return <figure className="measurement-chart">
    <figcaption>{label} ({unit}) · {min === max ? min : min + '–' + max}</figcaption>
    <svg viewBox="0 0 520 148" role="img" aria-label={label + ' trend for ' + values.length + ' entries'}>
      {[28, 76, 124].map(y => <line key={y} x1="12" x2="508" y1={y} y2={y} className="chart-gridline" />)}
      <polyline points={points.map(p => p.join(',')).join(' ')} />
      {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4"><title>{dateLabel(values[i].measured_on)} · {values[i][metric]} {unit}</title></circle>)}
    </svg>
  </figure>;
}

function Monthly({ date, onMilestone }) {
  const [period, setPeriod] = useState({ first: dateShift(date.slice(0, 7) + '-01', -1).slice(0, 7), last: date.slice(0, 7), year: Number(date.slice(0, 4)) });
  const query = useData('/analytics/months?' + new URLSearchParams(period));
  const ratio = row => row.consistency == null ? 'No scheduled sessions' : row.consistency + '% · ' + row.completed + ' of ' + row.scheduled + ' scheduled';
  return <section className="panel"><h2>Compare Months</h2>
    <form className="row wrap" onSubmit={event => { event.preventDefault(); setPeriod(Object.fromEntries(new FormData(event.currentTarget))); }}>
      <Field label="First month" name="first" type="month" defaultValue={period.first} required />
      <Field label="Second month" name="last" type="month" defaultValue={period.last} required />
      <Field label="Highlights year" name="year" type="number" min="1900" max="2200" defaultValue={period.year} required /><Button>Compare</Button>
    </form>
    <Load query={query}>{data => <>
      <div className="comparison">{[data.first, data.last].map((row, i) => <article key={i} className="panel"><h3>{longMonth(row.month)}</h3>
        <p>{row.workouts} workouts · {row.records} PRs · {minutes(row.seconds)} min</p><p className="muted">{ratio(row)}</p></article>)}</div>
      <h2>Yearly Highlights</h2>
      <div className="measurement-cards">{Object.entries(data.highlights).map(([key, row]) => <article className="panel" key={key}>
        <h3>{highlightNames[key]}</h3>{row ? <>
          <p>{longMonth(row.month)} · {key === 'consistency' ? ratio(row) : row[key]}</p>
          <Button onClick={() => onMilestone(highlightNames[key] + ' · ' + longMonth(row.month))}>Preview Card</Button>
        </> : <p className="muted">No qualifying month this year.</p>}
      </article>)}</div>
    </>}</Load>
  </section>;
}

function Milestone({ text, onClose }) {
  async function download() {
    await document.fonts.ready;
    const family = getComputedStyle(document.documentElement).fontFamily;
    const canvas = document.createElement('canvas');
    canvas.width = 1000; canvas.height = 540;
    const context = canvas.getContext('2d');
    context.fillStyle = '#000000'; context.fillRect(0, 0, 1000, 540);
    context.strokeStyle = '#a4bcbc'; context.lineWidth = 3; context.strokeRect(32, 32, 936, 476);
    context.fillStyle = '#a4bcbc'; context.font = '500 30px ' + family;
    context.fillText('GYMBRW: ELITE', 75, 125);
    context.fillStyle = '#ffffff'; context.font = '700 58px ' + family;
    context.fillText(text, 75, 288, 850);
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL(); anchor.download = 'gymbrw-achievement.png'; anchor.click();
  }
  return <Dialog title="Shareable Achievement" onClose={onClose}><div className="achievement">
    <Activity size={28} /><p>GYMBRW: ELITE</p><h2>{text}</h2></div>
    <Button primary onClick={download}><Download size={18} /> Download PNG</Button></Dialog>;
}
