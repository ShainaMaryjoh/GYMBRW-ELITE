import React, { useEffect, useRef, useState } from 'react';
import { Dumbbell, Flashlight, QrCode, Search } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, useAction, useData } from './api';
import { Alert, Button, Dialog, Field, Heading, Load, titleCase } from './ui';
import { Recovery } from './recovery';
import { muscleRegions } from './muscle-geometry';

export function Exercises() {
  const [params] = useSearchParams();
  const [days, setDays] = useState(7);
  const recovery = useData('/recovery?days=7');
  const longerVolume = useData(days === 30 ? '/recovery?days=30' : null);
  const volume = days === 30 ? longerVolume : recovery;
  const query = useData('/exercises');
  const profile = useData('/profile');
  const [muscle, setMuscle] = useState(() => {
    const requested = params.get('muscle');
    return Object.values(muscleRegions).some(view => view.some(region => region.code === requested)) ? requested : 'chest';
  });
  const [filterByMuscle, setFilterByMuscle] = useState(true);
  const muscleName = recovery.data?.find(item => item.code === muscle)?.name || titleCase(muscle);
  const [search, setSearch] = useState('');
  const [context, setContext] = useState('ALL');
  const [experience, setExperience] = useState(3);
  const [detail, setDetail] = useState(null);
  return <>
    <Heading title="Exercises & Explorer" action={<Link className="button primary" to="/exercises/scan"><QrCode size={18} /> Scan Equipment QR</Link>}>
      Browse exercises, training volume and muscle recovery.
    </Heading>
    <div className="filter-bar panel">
      <Field label="Search exercises" type="search" placeholder="Exercise or muscle" value={search} onChange={event => setSearch(event.target.value)} />
      <Field label="Available equipment"><select value={context} onChange={event => setContext(event.target.value)}>
        <option value="ALL">All equipment</option><option value="HOME">Home equipment</option><option value="GYM">Gym equipment</option>
      </select></Field>
      <Field label="Experience"><select value={experience} onChange={event => setExperience(Number(event.target.value))}>
        <option value="3">All levels</option><option value="1">Beginner</option><option value="2">Through Intermediate</option>
      </select></Field>
    </div>
    <section className="panel glass"><h2>Muscle Explorer</h2><p className="muted small">Estimated from your logged workouts</p>
      <Load query={recovery}>{data => <Recovery data={data} selected={muscle} onSelect={code => {
        setMuscle(code);
        setFilterByMuscle(true);
      }} days={days} onDays={setDays} volume={volume} />}</Load>
    </section>
    <section className="panel"><div className="row spread wrap"><h2>Exercise Library{filterByMuscle && ' · ' + muscleName}</h2>
      <Button onClick={() => setFilterByMuscle(!filterByMuscle)}>{filterByMuscle ? 'Clear Muscle Filter' : 'Filter by Selected Muscle'}</Button></div>
      <Load query={query}>{list => {
        const results = list.filter(exercise => {
          const available = !exercise.equipment_code || (profile.data?.equipment.includes(exercise.equipment_code) && (context === 'GYM' || exercise.portable));
          return exercise.experience <= experience && (context === 'ALL' || available) &&
            (!filterByMuscle || exercise.muscle_codes.split(',').includes(muscle)) &&
            [exercise.name, exercise.primary_muscles, exercise.secondary_muscles].join(' ').toLowerCase().includes(search.trim().toLowerCase());
        });
        return <ExerciseResults list={results} onOpen={setDetail} />;
      }}</Load>
    </section>
    {detail && <ExerciseDetail exercise={detail} onClose={() => setDetail(null)} />}
  </>;
}

function ExerciseResults({ list, onOpen }) {
  return list.length ? <ul className="clean divider">{list.map(item => <li key={item.id} className="row spread wrap">
    <div><button onClick={() => onOpen(item)} className="text-button">{item.name}</button>
      <p className="muted small">{item.primary_muscles}{item.attachment && ' · ' + item.attachment}</p></div>
    <Button onClick={() => onOpen(item)}>View Exercise</Button>
  </li>)}</ul> : <p className="muted">No exercises match your filters.</p>;
}

function ExerciseDetail({ exercise, onClose }) {
  const routines = useData('/routines');
  const today = useData('/today');
  const active = useData(today.data?.active ? '/workouts/' + today.data.active.id : null);
  const action = useAction();
  const [operation, setOperation] = useState('routine');
  const [selected, setSelected] = useState('');
  const [success, setSuccess] = useState('');
  return <Dialog title={exercise.name} onClose={onClose} sheet>
    <h3>Execution Instructions</h3><p>{exercise.instructions}</p>
    <dl className="details"><dt>Primary muscles</dt><dd>{exercise.primary_muscles}</dd>
      <dt>Secondary muscles</dt><dd>{exercise.secondary_muscles || 'None listed'}</dd>
      <dt>Equipment</dt><dd>{exercise.equipment || 'Bodyweight'}{exercise.attachment && ' · ' + exercise.attachment}</dd></dl>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      action.run(async () => {
        setSuccess('');
        const path = operation === 'routine' ? '/routines/' + selected + '/exercises' : '/workouts/' + active.data.id + '/exercises';
        await api(path, { method: 'POST', body: { exerciseId: exercise.id, ...(operation === 'substitute' && { replace: selected }) } });
        active.reload();
        setSuccess(operation === 'substitute' ? 'Exercise substituted.' : 'Exercise added.');
      });
    }}>
      <Alert error={action.error} />
      <Field label="Exercise action"><select value={operation} onChange={event => { setOperation(event.target.value); setSelected(''); setSuccess(''); }}>
        <option value="routine">Add to Routine</option><option value="workout" disabled={!active.data}>Add to Active Workout</option>
        <option value="substitute" disabled={!active.data?.exercises.some(item => !item.sets.length)}>Use as Substitute</option>
      </select></Field>
      {operation !== 'workout' && <Field label={operation === 'routine' ? 'Routine' : 'Exercise to replace'}><select value={selected} onChange={e => setSelected(e.target.value)} required>
        <option value="" disabled>Select an option</option>
        {(operation === 'routine' ? routines.data || [] : active.data?.exercises.filter(item => !item.sets.length) || [])
          .map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select></Field>}
      <Button primary busy={action.busy} disabled={operation !== 'workout' && !selected}>Apply</Button>
      {success && <p role="status">{success}</p>}
    </form>
  </Dialog>;
}

export function Equipment() {
  const { code } = useParams();
  const query = useData('/equipment/' + encodeURIComponent(code));
  const [detail, setDetail] = useState(null);
  return <>
    <Heading title="Equipment Exercises" back="/exercises/scan" />
    <Load query={query}>{machine => <div className="stack">
      <section className="panel glass machine"><Dumbbell size={36} /><div><h2>{machine.name}</h2>
        <p>{machine.location && machine.location + ' · '}{machine.exercises.length} compatible exercises</p></div></section>
      <section className="panel"><h2>Available Exercises</h2><ExerciseResults list={machine.exercises} onOpen={setDetail} /></section>
    </div>}</Load>
    {detail && <ExerciseDetail exercise={detail} onClose={() => setDetail(null)} />}
  </>;
}

export function Scanner() {
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState('');
  const [torch, setTorch] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [code, setCode] = useState('');
  const video = useRef(null);
  const track = useRef(null);
  const action = useAction();
  const navigate = useNavigate();
  const lookupRef = useRef();

  async function lookup(raw) {
    const normalized = raw.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,64}$/.test(normalized)) throw new Error('Enter a valid equipment code, such as DACS-001.');
    await api('/equipment/' + encodeURIComponent(normalized));
    setCamera(false);
    navigate('/exercises/equipment/' + normalized);
  }
  lookupRef.current = lookup;

  useEffect(() => {
    if (!camera) return;
    let stopped = false;
    let stream;
    let timer;
    let lastCode = '';
    async function open() {
      setMessage('');
      setTorch(false);
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setMessage('Live scanning needs trusted HTTPS on a phone. Enter the code below to continue.');
        setCamera(false);
        return;
      }
      try {
        const [{ default: decode }, videoStream] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } }),
        ]);
        stream = videoStream;
        if (stopped) { stream.getTracks().forEach(value => value.stop()); return; }
        track.current = stream.getVideoTracks()[0];
        setCanTorch(Boolean(track.current?.getCapabilities?.().torch));
        const player = video.current;
        player.srcObject = stream;
        await player.play();
        const canvas = document.createElement('canvas');
        const drawing = canvas.getContext('2d', { willReadFrequently: true });
        const started = Date.now();
        async function scan() {
          if (stopped) return;
          const size = Math.min(player.videoWidth, player.videoHeight);
          if (player.readyState >= 2 && size) {
            canvas.width = canvas.height = Math.min(size, 600);
            drawing.drawImage(player, (player.videoWidth - size) / 2, (player.videoHeight - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
            const image = drawing.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = decode(image.data, image.width, image.height)?.data;
            if (decoded && decoded !== lastCode) {
              lastCode = decoded;
              try { await lookupRef.current(decoded); return; }
              catch (problem) { if (!stopped) setMessage(problem.message); }
            } else if (!lastCode && Date.now() - started > 8000) setMessage('No readable code yet. Move closer, improve the lighting, or enter the code below.');
          }
          if (!stopped) timer = setTimeout(scan, 300);
        }
        scan();
      } catch (problem) {
        if (stopped) return;
        setMessage(problem.name === 'NotAllowedError' ? 'Camera access was denied. Allow access in browser settings or enter the code below.' :
          'The camera is unavailable. Enter the equipment code below.');
        setCamera(false);
      }
    }
    open();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach(value => value.stop()); track.current = null; };
  }, [camera]);

  return <>
    <Heading title="Scan Equipment QR" back="/exercises">Center the machine’s QR label inside the guide.</Heading>
    <section className="panel scanner">
      <div className="viewfinder">{camera ? <video ref={video} muted playsInline aria-label="Live camera preview" /> : <QrCode size={48} />}
        <span aria-hidden="true" className="scan-guide" /></div>
      <div className="row wrap">
        <Button primary onClick={() => { setCanTorch(false); setCamera(!camera); }}>{camera ? 'Stop Camera' : 'Start Camera'}</Button>
        {camera && canTorch && <Button aria-pressed={torch} onClick={async () => {
          try { await track.current.applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); }
          catch { setMessage('The flashlight is unavailable on this camera.'); }
        }}><Flashlight size={18} /> Flashlight</Button>}
      </div>
      <Alert error={message} />
      <form className="stack" onSubmit={event => { event.preventDefault(); action.run(() => lookup(code)); }}>
        <Field label="Enter equipment code" placeholder="DACS-001" value={code} onChange={event => setCode(event.target.value)} required maxLength={64} />
        <Alert error={action.error} /><Button busy={action.busy}><Search size={17} /> Look Up Equipment</Button>
      </form>
      <p className="muted small">Demo machine code: DACS-001</p><a href="/equipment-sticker.html" target="_blank" rel="noreferrer">Open printable demo sticker</a>
    </section>
  </>;
}
