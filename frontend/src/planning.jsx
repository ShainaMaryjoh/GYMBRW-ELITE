import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Clock3, Dumbbell, Plus, Target } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, useAction, useData } from './api';
import { Alert, Avatar, Badge, Button, dateLabel, dateShift, Dialog, Field, Heading, Load, Meter, titleCase } from './ui';
import { Recovery } from './recovery';
import { warmUpDrills } from './warm-up.js';
import { TodayWarmUp, WarmUpTimer } from './warm-up.jsx';

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const goals = { WEIGHT_LOSS: 'Weight loss', MUSCLE_GAIN: 'Muscle gain', STRENGTH: 'Strength improvement', ENDURANCE: 'Endurance' };
const goalUnits = { WEIGHT_LOSS: 'kg', MUSCLE_GAIN: 'kg', STRENGTH: 'workouts with PRs', ENDURANCE: 'training minutes' };
const durations = [15, 30, 45];
const pathDate = date => '/calendar?day=' + date;

export function Today({ user }) {
  const query = useData('/today');
  const recovery = useData('/recovery?days=7');
  const [muscle, setMuscle] = useState('chest');
  const [warmUp, setWarmUp] = useState(null);
  const action = useAction();
  const navigate = useNavigate();
  const refresh = query.reload;

  useEffect(() => {
    function onVisible() { if (!document.hidden) refresh(); }
    function onWorkoutChange(event) {
      if (event.key?.startsWith('gymbrw:workout:' + user.id + ':')) onVisible();
    }
    window.addEventListener('focus', onVisible);
    window.addEventListener('storage', onWorkoutChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('storage', onWorkoutChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, user.id]);

  async function start(sessionId) {
    const workout = await api('/workouts', { method: 'POST', body: { sessionId } });
    navigate('/workouts/' + workout.id + (workout.state === 'COMPLETED' ? '/summary' : ''));
  }

  return <Load query={query}>{today => {
    const featured = today.active || (today.scheduled_today ? today.next : null);
    const plannedKey = 'session:' + today.next?.id;
    const featuredKey = today.active && today.active.session_id == null ? 'workout:' + today.active.id :
      'session:' + (today.active?.session_id ?? today.next?.id);
    const featuredDrills = warmUpDrills(featured?.exercise_slugs);
    const plannedDrills = warmUpDrills(today.scheduled_today ? today.next.exercise_slugs : undefined);
    const value = today.quest;

    function returnToWorkout() {
      const active = warmUp.key === featuredKey ? today.active : null;
      const workoutId = active?.id ?? warmUp.workoutId;
      if (workoutId != null) return navigate('/workouts/' + workoutId);
      return start(warmUp.sessionId);
    }

    return <>
      <Heading title={'Welcome back, ' + user.full_name.split(/\s+/)[0]}>{dateLabel(today.date, { weekday: 'long', month: 'long', day: 'numeric' })}</Heading>
      <div className="today-layout">
        <div className="stack">
          <section className="glass training-hero">
            <div className="feature-content">
              <span className="eyebrow"><Dumbbell size={17} /> {today.active ? 'Workout in progress' : featured ? 'Next workout' : 'Training schedule'}</span>
              <h2>{featured?.title || (today.next ? 'Rest Day' : 'Ready to train?')}</h2>
              <p className="row">{featured ? <><span>{titleCase(featured.context || 'Open training')}</span>{featured.minutes && <><Clock3 size={16} /> {featured.minutes} min</>}</> :
                today.next ? <>Training resumes {dateLabel(today.next.scheduled_on, { weekday: 'long', month: 'short', day: 'numeric' })}.</> :
                  <>Schedule a routine or start a quick workout.</>}</p>
              <Alert error={action.error} />
              {today.active ? <Link className="button primary" to={'/workouts/' + today.active.id}>Resume Workout <ArrowRight size={18} /></Link> :
                featured ? <Button primary busy={action.busy} onClick={() => action.run(() => start(featured.id))}>Start Workout <ArrowRight size={18} /></Button> :
                  today.next ? <Link className="button primary" to="/plan">View Plan <ArrowRight size={18} /></Link> :
                    <Button primary busy={action.busy} onClick={() => action.run(() => start(null))}>Start Workout <ArrowRight size={18} /></Button>}
            </div>
          </section>
          <TodayWarmUp drills={featuredDrills} onStart={() => setWarmUp({
            key: featuredKey, first: featuredDrills[0], title: featured.title,
            workoutId: today.active?.id, sessionId: today.active ? today.active.session_id : featured.id,
          })} />
          <section className="panel glass">
            <div className="row spread wrap"><h2>Muscle Recovery</h2><Link to={'/exercises?muscle=' + encodeURIComponent(muscle)} className="small">View Full Recovery <ArrowRight size={15} /></Link></div>
            <p className="muted small">Estimated from your logged workouts</p>
            <Load query={recovery}>{data => <Recovery data={data} compact selected={muscle} onSelect={setMuscle} />}</Load>
          </section>
        </div>
        <aside className="stack">
          <section className="panel"><h2><Target size={20} /> Weekly Progress</h2>
            <p className="metric">{today.weekly_count} <span>of {today.weekly_target} workouts</span></p>
            <Meter value={today.weekly_count} max={today.weekly_target} /><Link className="small" to="/progress">View Progress <ArrowRight size={15} /></Link></section>
          <section className="panel"><h2><CalendarDays size={19} /> Next Scheduled</h2>{today.next ? <><h3>{today.next.title}</h3><p className="muted">{dateLabel(today.next.scheduled_on)} · {titleCase(today.next.context)} · {today.next.minutes} min</p>
            <Link className="small" to={pathDate(today.next.scheduled_on)}>View Calendar <ArrowRight size={15} /></Link></> : <p className="muted">No upcoming sessions.</p>}</section>
          {today.active && featuredKey !== plannedKey && <TodayWarmUp drills={plannedDrills}
            onStart={() => setWarmUp({ key: plannedKey, first: plannedDrills[0], title: today.next.title, sessionId: today.next.id })} />}
          <section className="panel quest-panel"><h2>Daily Quest</h2><h3>{value.name}</h3><p>{value.progress} of {value.target} {value.unit} · {value.reward} XP</p>
            <Meter value={value.progress} max={value.target} /><Link className="small" to="/quests">View Quests <ArrowRight size={15} /></Link></section>
        </aside>
      </div>
      {warmUp && <WarmUpTimer first={warmUp.first} workoutName={warmUp.title} refresh={refresh} onClose={() => setWarmUp(null)} onReturn={returnToWorkout}
        drills={warmUp.key === featuredKey ? featuredDrills : warmUp.key === plannedKey ? plannedDrills : []} />}
    </>;
  }}</Load>;
}

const getForm = event => new FormData(event.currentTarget);

function AssessmentForm({ profile, equipment, onSave }) {
  const [goal, setGoal] = useState(profile.kind || 'STRENGTH');
  const action = useAction();
  function save(event) {
    event.preventDefault();
    const input = getForm(event);
    const body = Object.fromEntries(input);
    body.days = input.getAll('days').map(Number);
    body.equipment = input.getAll('equipment');
    ['minutes', 'weight', 'height', 'target', 'weeklyTarget'].forEach(key => { body[key] = Number(body[key]); });
    action.run(async () => onSave(await api('/profile', { method: 'PUT', body })));
  }
  return <form className="stack panel" onSubmit={save}>
    <Alert error={action.error} />
    <div className="form-grid">
      <Field label="Experience"><select name="experience" defaultValue={profile.experience || 'BEGINNER'}>
        {['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}
      </select></Field>
      <Field label="Gender"><select name="gender" defaultValue={profile.gender || 'Prefer not to say'}>{['Prefer not to say', 'Woman', 'Man', 'Non-binary', 'Self-described'].map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Height (cm)" name="height" type="number" step=".01" min="30" max="300" defaultValue={profile.height_cm ?? ''} required error={action.error?.fields?.height} />
      <Field label="Weight (kg)" name="weight" type="number" step=".01" min="15" max="700" defaultValue={profile.weight_kg ?? ''} required error={action.error?.fields?.weight} />
      <Field label="Training location"><select name="context" defaultValue={profile.context}><option value="HOME">Home</option><option value="GYM">Gym</option></select></Field>
      <Field label="Time per session"><select name="minutes" defaultValue={profile.minutes}>{durations.map(value => <option key={value} value={value}>{value} minutes</option>)}</select></Field>
      <Field label="Goal"><select name="goal" value={goal} onChange={e => setGoal(e.target.value)}>{Object.entries(goals).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field key={goal} label={'Goal target (' + goalUnits[goal] + ')'} name="target" type="number" step=".01" min=".01" max="5000" defaultValue={goal === profile.kind ? profile.target : goal === 'STRENGTH' ? 5 : goal === 'ENDURANCE' ? 150 : ''} required />
      <Field label="Weekly workout target" name="weeklyTarget" type="number" min="1" max="7" defaultValue={profile.weekly_target} required />
    </div>
    <fieldset><legend>Training days</legend><div className="row wrap">
      {days.map((day, i) => <label className="check" key={day}><input type="checkbox" name="days" value={i + 1} defaultChecked={profile.training_days.split(',').includes(String(i + 1))} /> {day}</label>)}
    </div></fieldset>
    <fieldset><legend>Available equipment</legend><div className="row wrap">
      {equipment.map(item => <label className="check" key={item.code}><input type="checkbox" name="equipment" value={item.code} defaultChecked={profile.equipment.includes(item.code)} /> {item.name}</label>)}
    </div></fieldset>
    <Button primary busy={action.busy}>Save Assessment</Button>
  </form>;
}

export function Profile({ user, onUser, assessment = false }) {
  const profile = useData('/profile');
  const equipment = useData('/equipment');
  const navigate = useNavigate();
  const action = useAction();
  const [editing, setEditing] = useState(false);
  return <>
    <Heading title={assessment ? 'Fitness Assessment' : 'Your Profile'}>{assessment && 'Build a plan around your experience, goals and equipment.'}</Heading>
    <Load query={profile}>{data => <>
      {!assessment && <section className="panel rank-profile"><div className="row wrap">
        <Avatar member={{ ...user, has_avatar: Boolean(data.avatar_key) }} /><div><h2>{user.full_name}</h2><Badge tier={data.rank.tier} /></div>
        <div className="rank-numbers"><strong>{data.rank.xp} XP</strong> · Level {data.rank.level}</div></div>
        <p>{data.rank.workouts} eligible workouts · {data.rank.assessed ? 'Assessment saved' : 'Assessment pending'}</p>
        <Meter value={data.rank.xp % data.rank.xp_per_level} max={data.rank.xp_per_level} />
        {data.rank.next_tier && <p className="muted">{data.rank.next_tier} Rank unlocks at {data.rank.next_workouts} eligible workouts{!data.rank.assessed && ' after your assessment'}.</p>}
        <div className="row wrap">{data.rank.milestones.map(milestone => <Badge key={milestone.tier} tier={milestone.tier} />)}</div>
        <form className="row wrap" onSubmit={event => {
          event.preventDefault();
          const body = getForm(event);
          action.run(async () => { await api('/profile/avatar', { method: 'POST', body }); profile.reload(); });
        }}><Field label="Leaderboard profile photo" name="file" type="file" accept="image/jpeg,image/png,image/webp" required /><Button busy={action.busy}>Save Photo</Button></form>
        <Alert error={action.error} />
      </section>}
      {!assessment && data.kind && <section className="panel goal-panel"><h2>{goals[data.kind]}</h2>
        <p>{data.goal_current} of {data.target} {goalUnits[data.kind]} · {data.goal_percent}%</p><Meter value={data.goal_percent} max={100} />
      </section>}
      {!assessment && !editing && <Button onClick={() => setEditing(true)}>{data.experience ? 'Edit Assessment' : 'Start Assessment'}</Button>}
      {(assessment || editing) && <Load query={equipment}>{list => <AssessmentForm profile={data} equipment={list} onSave={result => {
        profile.setData(result); onUser({ ...user, assessed: true }); setEditing(false);
        if (assessment) navigate('/plan');
      }} />}</Load>}
    </>}</Load>
  </>;
}

export function Plan() {
  const sessions = useData('/sessions');
  const routines = useData('/routines');
  const profile = useData('/profile');
  const exercises = useData('/exercises');
  const today = useData('/today');
  const action = useAction();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [editor, setEditor] = useState(null);
  const [scheduling, setScheduling] = useState(null);
  const [sessionEditor, setSessionEditor] = useState(null);
  const [routine, setRoutine] = useState(null);
  const day = today.data?.date;
  const requestedDay = scheduling?.scheduled_on ?? state?.calendarDay;
  const monday = day && dateShift(day, -((new Date(day + 'T12:00Z').getUTCDay() + 6) % 7));
  const week = monday ? Array.from({ length: 7 }, (_, i) => dateShift(monday, i)) : [];

  function suggest(event) {
    event.preventDefault();
    const input = new URLSearchParams(getForm(event));
    action.run(async () => setEditor(await api('/routines/suggestion?' + input)));
  }

  function submitSchedule(event) {
    event.preventDefault();
    const input = getForm(event);
    const body = { date: input.get('date') };
    const existing = scheduling.scheduled_on;
    if (!existing) body.routineId = scheduling.id;
    action.run(async () => {
      await api('/sessions' + (existing ? '/' + scheduling.id : ''), { method: existing ? 'PATCH' : 'POST', body });
      setScheduling(null);
      sessions.reload();
    });
  }

  function quick() {
    action.run(async () => {
      const result = await api('/workouts', { method: 'POST', body: {} });
      navigate('/workouts/' + result.id);
    });
  }
  return <>
    <Heading title="Plan & Routines" action={<Button onClick={quick} busy={action.busy}><Plus size={18} /> Quick Workout</Button>}>Build training around your week.</Heading>
    <Alert error={action.error} />
    <div className="split">
      <div className="stack">
        <section className="panel"><div className="row spread"><h2>Weekly Schedule</h2><Link to="/profile" className="small">Edit training days</Link></div>
          <div className="week-strip">{week.map((date, i) => <Link aria-current={date === day ? 'date' : undefined} key={date} to={pathDate(date)}>
            <span>{days[i]}</span><time className="date-number" dateTime={date}>{Number(date.slice(-2))}</time><small>{sessions.data?.filter(s => s.scheduled_on === date).length || (profile.data?.training_days.split(',').includes(String(i + 1)) ? 'Train' : 'Rest')}</small></Link>)}</div>
          <Load query={sessions}>{list => list.length ? <ul className="clean divider">{list.map(s => <li key={s.id} className="row spread wrap">
            <div><strong>{s.title}</strong><div className="muted small">{dateLabel(s.scheduled_on)} · {titleCase(s.context)} · {s.minutes} min · {s.state === 'SCHEDULED' && s.scheduled_on < day ? 'Missed' : titleCase(s.state)}</div></div>
            {s.workout_id ? <Link className="small" to={'/workouts/' + s.workout_id + (s.state === 'COMPLETED' ? '/summary' : '')}>Open</Link> :
              <div className="row wrap"><Button onClick={() => setSessionEditor(s)}>Edit Exercises</Button><Button onClick={() => setScheduling(s)}>Reschedule</Button></div>}
          </li>)}</ul> : <p className="muted">Save a routine and schedule your first session.</p>}</Load>
        </section>
        <section className="panel"><h2>Suggested Plan</h2>
          <Load query={profile}>{data => <form className="row wrap" onSubmit={suggest}><Field label="Location"><select name="context" defaultValue={data.context}><option value="HOME">Home</option><option value="GYM">Gym</option></select></Field>
            <Field label="Duration"><select name="minutes" defaultValue={data.minutes}>{durations.map(d => <option key={d} value={d}>{d} minutes</option>)}</select></Field>
            <Button primary busy={action.busy}>Generate Plan</Button></form>}</Load>
        </section>
      </div>
      <section className="panel"><div className="row spread"><h2>Routine Templates</h2><Button onClick={() => setEditor({ name: '', context: 'HOME', minutes: 30, exercises: [] })}><Plus size={16} /> New</Button></div>
        <Load query={routines}>{list => list.length ? <ul className="clean divider">{list.map(item => <li key={item.id}>
          <button className="text-button" onClick={() => setRoutine(item)}>{item.name}</button><p className="muted small">{titleCase(item.context)} · {item.minutes} min · {item.exercises.length} exercises</p>
          <div className="row wrap"><Button onClick={() => setEditor(item)}>Edit</Button><Button primary onClick={() => setScheduling(item)}>Schedule</Button></div>
        </li>)}</ul> : <p className="muted">Generate a plan or build your own workout template.</p>}</Load>
      </section>
    </div>
    {editor && <Dialog title={editor.id ? 'Edit Routine' : 'Save Routine'} onClose={() => setEditor(null)}>
      <Load query={exercises}>{list => <RoutineEditor editor={editor} list={list} onSave={async body => {
        const saved = await api('/routines' + (editor.id ? '/' + editor.id : ''), { method: editor.id ? 'PUT' : 'POST', body });
        setEditor(null); routines.reload(); if (!editor.id) setScheduling({ id: saved.id, name: body.name });
      }} />}</Load>
    </Dialog>}
    {sessionEditor && <SessionExerciseDialog session={sessionEditor} exercises={exercises} onClose={() => setSessionEditor(null)} />}
    {scheduling && <Dialog title={scheduling.scheduled_on ? 'Reschedule Session' : 'Schedule Routine'} onClose={() => setScheduling(null)}>
      <form className="stack" onSubmit={submitSchedule}><Alert error={action.error} />
        <Field label="Training date" type="date" name="date" min={day} defaultValue={requestedDay >= day ? requestedDay : day} required />
        <Button primary busy={action.busy}>Save Session</Button>
      </form>
    </Dialog>}
    {routine && <Dialog title={routine.name} onClose={() => setRoutine(null)}><ol>{routine.exercises.map((item, index) => <li key={index}>{item.name}</li>)}</ol></Dialog>}
  </>;
}

function RoutineEditor({ editor, list, onSave }) {
  const [order, setOrder] = useState(editor.exercises.map(item => item.id));
  const action = useAction();
  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    const fields = getForm(event);
    action.run(() => onSave({ name: fields.get('name'), context: fields.get('context'), minutes: Number(fields.get('minutes')), exercises: order }));
  }}>
    <Alert error={action.error} />
    <Field label="Routine name" name="name" required maxLength="100" defaultValue={editor.name} />
    <div className="form-grid">
      <Field label="Location"><select name="context" defaultValue={editor.context}><option value="HOME">Home</option><option value="GYM">Gym</option></select></Field>
      <Field label="Duration"><select name="minutes" defaultValue={editor.minutes}>{durations.map(d => <option key={d} value={d}>{d} minutes</option>)}</select></Field>
    </div>
    <ExerciseOrder order={order} setOrder={setOrder} list={list} />
    <Button primary busy={action.busy} disabled={!order.length || order.length > 20}>Save Routine</Button>
  </form>;
}

function SessionExerciseDialog({ session, exercises, onClose }) {
  const query = useData('/sessions/' + session.id + '/exercises');
  return <Dialog title={'Edit Exercises · ' + session.title} onClose={onClose}>
    <Load query={query}>{selected => <Load query={exercises}>{list => <SessionExerciseEditor
      sessionId={session.id} selected={selected} list={list} onSave={onClose} />}</Load>}</Load>
  </Dialog>;
}

function SessionExerciseEditor({ sessionId, selected, list, onSave }) {
  const [order, setOrder] = useState(selected.map(item => item.id));
  const action = useAction();
  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    action.run(async () => {
      await api('/sessions/' + sessionId + '/exercises', { method: 'PUT', body: { exercises: order } });
      onSave();
    });
  }}>
    <Alert error={action.error} />
    <ExerciseOrder order={order} setOrder={setOrder} list={list} />
    <Button primary busy={action.busy} disabled={!order.length || order.length > 20}>Save Exercises</Button>
  </form>;
}

function ExerciseOrder({ order, setOrder, list }) {
  function change(index, offset) {
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
  }

  return <>
    <ol className="clean divider">{order.map((id, index) => <li className="row spread wrap" key={index}><span>{index + 1}. {list.find(item => item.id === id)?.name}</span><div className="row">
      <Button type="button" aria-label="Move up" disabled={index === 0} onClick={() => change(index, -1)}>↑</Button>
      <Button type="button" aria-label="Move down" disabled={index === order.length - 1} onClick={() => change(index, 1)}>↓</Button>
      <Button type="button" onClick={() => setOrder(order.filter((_, i) => index !== i))}>Remove</Button></div></li>)}</ol>
    <Field label="Add exercise"><select value="" onChange={event => setOrder([...order, Number(event.target.value)])}><option value="" disabled>Select exercise</option>
      {list.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></Field>
  </>;
}
