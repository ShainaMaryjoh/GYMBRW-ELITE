import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Clock3, Dumbbell, Plus, Trophy } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, readLocal, useAction, useData, uuid } from './api';
import { RECOVERY_STATUS } from './recovery-status';
import { Alert, Button, clockText, dateLabel, Dialog, Field, Heading, Load, minutes, Status, titleCase } from './ui';
import { WarmUpSuggestions } from './warm-up.jsx';

const workoutBack = calendarDay => calendarDay ? '/calendar?day=' + encodeURIComponent(calendarDay) : '/today';

function useQueue(member, id) {
  const key = 'gymbrw:queue:' + member + ':' + id;
  const [pending, setPending] = useState(() => readLocal(key, []));
  const queue = useRef(pending);
  const syncing = useRef(false);
  const [status, setStatus] = useState(pending.length ? 'Queued' : 'Synced');
  const [error, setError] = useState('');

  function store(next) {
    localStorage.setItem(key, JSON.stringify(next));
    queue.current = next;
    setPending(next);
  }

  async function sync() {
    if (syncing.current || !queue.current.length) return;
    if (!navigator.onLine) { setStatus('Queued'); return; }
    syncing.current = true;
    setError('');
    setStatus('Syncing');
    try {
      while (queue.current.length) {
        const item = queue.current[0];
        const path = '/workouts/' + id + '/sets/' + item.id;
        if (item.deleted) await api(path + '?actionId=' + item.actionId, { method: 'DELETE' });
        else await api(path, { method: 'PUT', body: item.body });
        store(queue.current.slice(1));
      }
      setStatus('Synced');
      return true;
    } catch (problem) {
      setStatus(navigator.onLine ? 'Failed' : 'Queued');
      setError(problem.message);
    } finally { syncing.current = false; }
  }
  useEffect(() => {
    window.addEventListener('online', sync);
    sync();
    return () => window.removeEventListener('online', sync);
  }, []);
  return {
    pending, status, error, sync,
    enqueue(item) {
      store([...queue.current, item]);
      setStatus('Saved locally');
      sync();
    },
    discard() {
      store(queue.current.slice(1));
      setError('');
      if (queue.current.length) sync();
      else setStatus('Synced');
    },
  };
}

export function WorkoutRoute({ user, summary = false, edit = false }) {
  const { id } = useParams();
  const { state } = useLocation();
  const calendarDay = state?.calendarDay;
  const storage = 'gymbrw:workout:' + user.id + ':' + id;
  const query = useData('/workouts/' + id, { initial: readLocal(storage, null) });
  function update(next) {
    localStorage.setItem(storage, JSON.stringify(next));
    query.setData(next);
  }
  useEffect(() => {
    if (query.data) localStorage.setItem(storage, JSON.stringify(query.data));
  }, [query.data, storage]);
  return <Load query={query}>{data => summary || (!edit && data.state === 'COMPLETED') ? <WorkoutSummary data={data} calendarDay={calendarDay} /> :
    <WorkoutEditor key={id + ':' + edit} user={user} data={data} update={update} reload={query.reload} edit={edit} calendarDay={calendarDay} />}</Load>;
}

function WorkoutEditor({ data, user, update, reload, edit, calendarDay }) {
  const queue = useQueue(user.id, data.id);
  const navigate = useNavigate();
  const action = useAction();
  const [picker, setPicker] = useState(null);
  const [setEditor, setSetEditor] = useState(null);
  const [finish, setFinish] = useState(false);
  const [discard, setDiscard] = useState(false);
  const draftKey = 'gymbrw:notes:' + user.id + ':' + data.id;
  const [notes, setNotes] = useState(() => readLocal(draftKey, data.notes));
  const [now, setNow] = useState(Date.now());
  const restKey = 'gymbrw:rest:' + user.id + ':' + data.id;
  const [rest, setRest] = useState(() => readLocal(restKey, 0));
  const [plate, setPlate] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const elapsed = edit ? data.elapsed_seconds : Math.max(0, Math.floor((now - new Date(data.started_at)) / 1000));
  const restSeconds = Math.max(0, Math.ceil((rest - now) / 1000));
  const workoutPath = '/workouts/' + data.id;
  const localSets = (exercise) => {
    const sets = new Map(exercise.sets.map(value => [value.id, value]));
    for (const item of queue.pending) {
      if (item.deleted) sets.delete(item.id);
      else if (item.body.exercise === exercise.id) sets.set(item.id, item.value);
    }
    return [...sets.values()];
  };

  function applySet(body) {
    const id = setEditor.value?.id || uuid();
    const value = { id, reps: body.reps, weight_kg: body.weight, duration_seconds: body.duration, effort: body.effort, working: body.working, notes: body.notes };
    action.run(async () => {
      queue.enqueue({ id, value, body: { ...body, actionId: uuid(), exercise: setEditor.exercise.id } });
      setSetEditor(null);
    });
  }

  useEffect(() => {
    if (queue.status === 'Synced') reload();
  }, [queue.status]);

  function complete(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    action.run(async () => {
      const saved = await api(workoutPath + (edit ? '' : '/complete'), { method: edit ? 'PATCH' : 'POST',
        body: { date: form.get('date'), notes, ...(edit && { elapsedSeconds: Number(form.get('elapsedSeconds')) }) } });
      localStorage.removeItem(draftKey);
      update(saved);
      navigate(workoutPath + '/summary', { state: { calendarDay } });
    });
  }

  return <>
    <Heading title={data.title} back={edit ? workoutPath + '/summary' : workoutBack(calendarDay)} action={<Button primary onClick={() => setFinish(true)} disabled={queue.pending.length > 0 || queue.status === 'Syncing'}>
      {edit ? 'Save Changes' : 'Complete Workout'}</Button>}>{edit ? 'Edit completed workout' : 'Active Workout'}</Heading>
    <div className="timer-bar tabular-nums glass row wrap">
      <div><Clock3 size={18} /> <span>Elapsed</span> <strong>{clockText(elapsed)}</strong></div>
      <div><span>Rest</span> <strong>{clockText(restSeconds)}</strong></div>
      <Button onClick={() => { const next = restSeconds ? 0 : Date.now() + 90000; setRest(next); localStorage.setItem(restKey, JSON.stringify(next)); }}>{restSeconds ? 'Stop Rest' : 'Start 90s Rest'}</Button>
      <Button onClick={() => setPlate(true)}>Plate Calculator</Button>
      <span role="status" className="sync-label">{queue.status}{queue.pending.length ? ' · ' + queue.pending.length + ' queued' : ''}</span>
    </div>
    <Alert error={queue.status === 'Failed' && queue.error} />
    {queue.status === 'Failed' && <div className="row wrap"><Button onClick={queue.sync}>Retry</Button><Button onClick={() => setDiscard('queue')}>Discard Failed Change</Button></div>}
    <Alert error={action.error} />
    <WarmUpSuggestions slugs={data.exercises.map(exercise => exercise.slug)} />
    <div className="stack">
      {data.exercises.map(exercise => {
        const sets = localSets(exercise);
        const canChangeExercise = !sets.length && !queue.pending.length && !action.busy;
        return <article className="panel exercise-log tabular-nums" key={exercise.id}>
          <div className="row spread wrap"><h2><Dumbbell size={19} /> {exercise.name}</h2>
            <div className="row wrap">
              <Button onClick={() => setPicker(exercise)} disabled={!canChangeExercise}>Substitute</Button>
              <Button aria-label={'Remove ' + exercise.name} disabled={!canChangeExercise} onClick={() => action.run(async () => {
                await api(workoutPath + '/exercises/' + exercise.id, { method: 'DELETE' });
                reload();
              })}>Remove Exercise</Button>
            </div>
          </div>
          {exercise.previous ? <p className="muted small">Previous · {exercise.metric === 'TIMED' ? exercise.previous.duration_seconds + ' sec' : exercise.previous.weight_kg + ' kg × ' + exercise.previous.reps + ' reps'} · {dateLabel(exercise.previous.workout_day)}</p> :
            <p className="muted small">No previous working sets.</p>}
          <ul className="clean divider">{sets.map((set, index) => <li key={set.id} className="row spread wrap">
            <div><strong>Set {index + 1}</strong> · {exercise.metric === 'TIMED' ? set.duration_seconds + ' sec' : set.weight_kg + ' kg × ' + set.reps}
              {set.effort && ' · RPE ' + set.effort}{!set.working && ' · Warm-up'}{set.notes && <div className="muted small">{set.notes}</div>}</div>
            <div className="row"><Button onClick={() => setSetEditor({ exercise, value: set })}>Edit</Button><Button onClick={() => {
              action.run(async () => queue.enqueue({ id: set.id, deleted: true, actionId: uuid() }));
            }}>Remove</Button></div></li>)}</ul>
          <div className="row wrap"><Button primary onClick={() => setSetEditor({ exercise })}><Plus size={17} /> Log Set</Button>
            {(sets.length > 0 || exercise.previous) && <Button onClick={() => setSetEditor({ exercise, value: { ...(sets.at(-1) || exercise.previous), id: undefined } })}>Copy Previous Set</Button>}</div>
        </article>;
      })}
      <Button onClick={() => setPicker({})} disabled={queue.pending.length > 0}><Plus size={18} /> Add Exercise</Button>
      <section className="panel"><Field label="Workout notes"><textarea maxLength={2000} value={notes} onChange={event => {
        setNotes(event.target.value); localStorage.setItem(draftKey, JSON.stringify(event.target.value));
      }} /></Field></section>
      <Button className="danger" onClick={() => setDiscard('workout')}>{edit ? 'Delete Workout' : 'Discard Workout'}</Button>
    </div>
    {picker && <ExercisePicker replace={picker} onClose={() => setPicker(null)} onChoose={async item => {
      await api(workoutPath + '/exercises', { method: 'POST', body: { exerciseId: item.id, replace: picker.id } });
      setPicker(null); reload();
    }} />}
    {setEditor && <SetDialog {...setEditor} onSave={applySet} onClose={() => setSetEditor(null)} />}
    {plate && <PlateCalculator onClose={() => setPlate(false)} />}
    {finish && <Dialog title={edit ? 'Save Workout Changes' : 'Complete Workout'} onClose={() => setFinish(false)}>
      <form className="stack" onSubmit={complete}><Alert error={action.error} />
        <Field label="Workout date" type="date" name="date" required defaultValue={data.workout_day} />
        {edit && <Field label="Elapsed time (seconds)" type="number" name="elapsedSeconds" min="0" max="604800" required defaultValue={data.elapsed_seconds} />}
        <Button primary busy={action.busy}>{edit ? 'Save Changes' : 'Save & View Summary'}</Button>
      </form></Dialog>}
    {discard && <Dialog title={discard === 'queue' ? 'Discard Failed Change?' : 'Delete Workout?'} onClose={() => setDiscard(false)}>
      <p>{discard === 'queue' ? 'The queued change will be removed from this device.' : 'This permanently deletes the workout and its sets.'}</p><Alert error={action.error} />
      <Button className="danger" busy={action.busy} onClick={() => action.run(async () => {
        if (discard === 'queue') { queue.discard(); setDiscard(false); reload(); return; }
        await api(workoutPath, { method: 'DELETE' });
        for (const key of ['workout', 'queue', 'notes', 'rest']) localStorage.removeItem('gymbrw:' + key + ':' + user.id + ':' + data.id);
        navigate(workoutBack(calendarDay));
      })}>Confirm {discard === 'queue' ? 'Discard' : 'Delete'}</Button></Dialog>}
  </>;
}

function SetDialog({ exercise, value, onClose, onSave }) {
  return <Dialog title={(value?.id ? 'Edit Set' : 'Log Set') + ' · ' + exercise.name} onClose={onClose} sheet>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const f = new FormData(event.currentTarget);
      onSave({ reps: Number(f.get('reps')), weight: Number(f.get('weight')), duration: Number(f.get('duration')),
        effort: f.get('effort') ? Number(f.get('effort')) : null, working: f.has('working'), notes: f.get('notes') });
    }}>
      <div className="form-grid">
        <Field label="Reps" name="reps" type="number" min={exercise.metric === 'REPS' ? 1 : 0} max="999" defaultValue={value?.reps ?? (exercise.metric === 'TIMED' ? 0 : 8)} required />
        <Field label="Weight (kg)" name="weight" type="number" min="0" max="5000" step=".01" defaultValue={value?.weight_kg ?? 0} required />
        <Field label="Duration (seconds)" name="duration" type="number" min={exercise.metric === 'TIMED' ? 1 : 0} max="86400" defaultValue={value?.duration_seconds ?? (exercise.metric === 'TIMED' ? 30 : 0)} required />
        <Field label="Effort (RPE 1–10)" name="effort" type="number" min="1" max="10" defaultValue={value?.effort ?? ''} />
      </div>
      <Field label="Set notes" name="notes" defaultValue={value?.notes ?? ''} maxLength="500" />
      <label className="check"><input type="checkbox" name="working" defaultChecked={value?.working ?? true} /> Working set</label>
      <Button primary>Save Set</Button>
    </form>
  </Dialog>;
}

export function ExercisePicker({ replace, onChoose, onClose }) {
  const query = useData('/exercises');
  const recovery = useData('/recovery?days=7');
  const recoveryByCode = new Map(recovery.data?.map(muscle => [muscle.code, muscle]));
  const [search, setSearch] = useState('');
  const [ready, setReady] = useState(false);
  const action = useAction();
  return <Dialog title={replace?.id ? 'Substitute Exercise' : 'Add Exercise'} onClose={onClose} sheet>
    <div className="row wrap"><Field label="Search exercises" value={search} onChange={event => setSearch(event.target.value)} />
      <label className="check exercise-ready-filter" style={{ '--recovery-color': RECOVERY_STATUS.Ready.color }}>
        <input type="checkbox" checked={ready} onChange={event => setReady(event.target.checked)} /> Ready muscles
      </label></div>
    <Alert error={action.error} />
    <Load query={query}>{list => {
      const term = search.toLowerCase();
      const results = list.filter(item => item.name.toLowerCase().includes(term))
        .map(item => ({
          item,
          muscles: item.primary_codes.split(',').map(code => recoveryByCode.get(code)).filter(Boolean),
        }))
        .filter(({ muscles }) => !ready || muscles.some(muscle => muscle.status === RECOVERY_STATUS.Ready.label));
      return results.length ? <ul className="clean divider">{results.map(({ item, muscles }) => <li key={item.id} className="row spread wrap">
        <div>
          <strong>{item.name}</strong>
          {muscles.length ? <ul className="clean exercise-muscle-statuses" aria-label="Primary muscle recovery">
            {muscles.map(muscle => <li key={muscle.code} className="row wrap">
              <span className="muted small">{muscle.name}</span><Status status={muscle.status} />
            </li>)}
          </ul> : <div className="muted small">{item.primary_muscles}</div>}
          {item.pattern === replace?.pattern && <div className="muted small">Matching movement</div>}
        </div>
        <Button busy={action.busy} onClick={() => action.run(() => onChoose(item))}>Select</Button>
      </li>)}</ul> : <p className="muted">No exercises match your filters.</p>;
    }}</Load>
  </Dialog>;
}

function PlateCalculator({ onClose }) {
  const [target, setTarget] = useState(60);
  const [bar, setBar] = useState(20);
  let units = Math.round((target - bar) * 200) / 2;
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25].flatMap(plate => {
    const count = Math.floor(Math.max(0, units) / (plate * 100));
    units -= count * plate * 100;
    return count ? [count + ' × ' + plate + ' kg'] : [];
  });
  return <Dialog title="Barbell Plate Calculator" onClose={onClose} sheet>
    <div className="form-grid"><Field label="Total weight (kg)" type="number" min="0" step=".25" value={target} onChange={e => setTarget(Number(e.target.value))} />
      <Field label="Bar weight (kg)" type="number" min="0" step=".25" value={bar} onChange={e => setBar(Number(e.target.value))} /></div>
    {target < bar ? <p>Total weight must be at least the bar weight.</p> : <><p>Per side: {plates.join(', ') || 'Empty bar'}</p>{units > 0 && <p className="muted">Closest load below target: {target - 2 * units / 100} kg.</p>}</>}
  </Dialog>;
}

function WorkoutSummary({ data, calendarDay }) {
  const count = data.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
  return <>
    <Heading title={data.title} back={workoutBack(calendarDay)} action={<Link className="button" state={{ calendarDay }} to={'/workouts/' + data.id + '/edit'}>Edit Workout</Link>}>Workout Summary · {dateLabel(data.workout_day)}</Heading>
    <section className="panel glass summary-hero"><div><Dumbbell /><strong>{count}</strong><span>Sets</span></div>
      <div><Clock3 /><strong>{minutes(data.elapsed_seconds)}</strong><span>Minutes</span></div>
      <div><Trophy /><strong>{data.records?.length || 0}</strong><span>Personal records</span></div></section>
    <div className="split">
      <section className="panel"><h2>Logged Exercises</h2><ul className="clean divider tabular-nums">{data.exercises.filter(e => e.sets.length).map(e => <li key={e.id}><strong>{e.name}</strong>
        <p className="muted">{e.sets.map(s => e.metric === 'TIMED' ? s.duration_seconds + ' sec' : s.weight_kg + ' kg × ' + s.reps).join(' · ')}</p></li>)}</ul>
        {data.notes && <p>{data.notes}</p>}
        <WarmUpSuggestions slugs={data.exercises.map(exercise => exercise.slug)} />
      </section>
      <div className="stack"><section className="panel"><h2>Improvements & PRs</h2>
        {data.records?.length ? <ul className="clean divider tabular-nums">{data.records.map((pr, i) => <li key={i}><strong>{pr.name}</strong><div>{pr.metric === 'DURATION' ? pr.duration_seconds + ' sec' : pr.weight_kg + ' kg × ' + pr.reps}</div></li>)}</ul> : <p className="muted">No new personal records.</p>}
        {data.award && <p>XP · {data.award.state === 'AWARDED' ? '+' + data.award.amount + ' XP' : data.award.state === 'CAPPED' ? 'Daily cap reached' : data.award.state === 'PENDING' ? 'Pending review' : 'Rejected'}</p>}</section>
      <section className="panel"><h2>Next Planned Workout</h2>{data.next ? <><p>{data.next.title} · {dateLabel(data.next.scheduled_on)}</p><Link to={'/calendar?day=' + data.next.scheduled_on}>View Calendar <ArrowRight size={16} /></Link></> :
        <Link to="/plan">Plan a Workout <ArrowRight size={16} /></Link>}</section></div>
    </div>
  </>;
}
