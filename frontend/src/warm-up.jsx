import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleCheck, Clock3, Play, X } from 'lucide-react';
import { useAction } from './api';
import { Alert, Button, clockText, Dialog } from './ui';
import { advanceWarmUp, remainingWarmUp, startWarmUp, toggleWarmUpPause, warmUpDrills } from './warm-up.js';
import './warm-up.css';

function DrillList({ drills }) {
  return <ol className="warm-up-list">{drills.map(drill => <li key={drill.id}>{drill.name}</li>)}</ol>;
}

export function WarmUpSuggestions({ slugs }) {
  const drills = warmUpDrills(slugs);
  if (!drills.length) return null;
  return <section className="warm-up-suggestions"><h3>Warm-Up Suggestions</h3><DrillList drills={drills} /></section>;
}

export function TodayWarmUp({ drills, onStart }) {
  if (!drills.length) return null;
  const seconds = drills.reduce((sum, drill) => sum + drill.seconds, 0);
  return <section className="panel warm-up-preview">
    <div className="row spread wrap">
      <h2>Today’s Warm-Up</h2>
      <span className="row muted small tabular-nums warm-up-estimate"><Clock3 size={16} aria-hidden="true" /> {clockText(seconds)} estimated</span>
    </div>
    <DrillList drills={drills} />
    <Button primary onClick={onStart}><Play size={17} aria-hidden="true" /> Start Warm-Up</Button>
  </section>;
}

function TimerHeader({ workoutName, onClose }) {
  return <header className="warm-up-header">
    <Button className="warm-up-back" aria-label="Back to Today" onClick={onClose}>
      <ArrowLeft size={17} aria-hidden="true" /><span>Back to Today</span>
    </Button>
    <div className="warm-up-brand"><img src="/logo.png" alt="" />
      <div className="warm-up-brand-text"><span className="warm-up-workout-name">{workoutName}</span><span className="warm-up-brand-tag">Warm-Up</span></div>
    </div>
    <Button className="warm-up-close" aria-label="Close warm-up" onClick={onClose}><X size={19} aria-hidden="true" /></Button>
  </header>;
}

function elapsedLabel(value) {
  const seconds = Math.round(value);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? minutes + ' min ' + remainder + ' sec' : seconds + ' sec';
}

export function WarmUpTimer({ first, workoutName, drills, refresh, onClose, onReturn }) {
  const returnAction = useAction();
  const completionHeading = useRef(null);
  const [run, setRun] = useState(() => {
    const now = Date.now();
    return { ...startWarmUp(first, now), now };
  });
  const running = Boolean(run.current);
  const ticking = running && run.pausedAt === null;

  useEffect(() => {
    if (!ticking) return;
    function tick() {
      const now = Date.now();
      setRun(previous => ({ ...advanceWarmUp(previous, drills, now), now }));
    }
    tick();
    const interval = setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [drills, ticking]);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => { if (!document.hidden) refresh(); }, 4000);
    return () => clearInterval(interval);
  }, [refresh, running]);

  useEffect(() => {
    if (!running) completionHeading.current?.focus();
  }, [running]);

  const current = run.current;
  const header = <TimerHeader workoutName={workoutName} onClose={onClose} />;
  if (!current) return <Dialog title="Warm-up complete" onClose={onClose} className="warm-up-dialog" header={header}>
    <div className="warm-up-completion">
      <span className="warm-up-check"><CircleCheck size={32} aria-hidden="true" /></span>
      <div>
        <p className="warm-up-step tabular-nums">{run.completed.length} of {run.completed.length} drills · {elapsedLabel(run.elapsedSeconds)}</p>
        <h2 ref={completionHeading} tabIndex={-1}>Warm-up complete</h2>
      </div>
      <Alert error={returnAction.error} />
      <div className="warm-up-end-actions">
        <Button primary busy={returnAction.busy} onClick={() => returnAction.run(onReturn)}>
          Return to Workout <ArrowRight size={17} aria-hidden="true" />
        </Button>
        <Button onClick={onClose}>Back to Today</Button>
      </div>
    </div>
  </Dialog>;

  function pause() {
    const now = Date.now();
    setRun(previous => ({ ...toggleWarmUpPause(advanceWarmUp(previous, drills, now), now), now }));
  }

  function nextDrill() {
    const now = Date.now();
    setRun(previous => ({ ...advanceWarmUp(previous, drills, now, { next: true }), now }));
  }

  const position = run.completed.length + 1;
  const upcoming = drills.filter(drill => drill.id !== current.id && !run.completed.includes(drill.id));
  const totalSeconds = run.coveredSeconds + current.seconds + upcoming.reduce((sum, drill) => sum + drill.seconds, 0);
  const remaining = remainingWarmUp(run, run.now);
  const drillProgress = current.seconds - remaining;
  const cue = remaining > current.seconds / 2 ? ' Switch sides halfway.' : ' Now switch to the other side.';
  return <Dialog title={current.name} onClose={onClose} className="warm-up-dialog" header={header}>
    <div className="warm-up-timer">
      <div className="warm-up-drill">
        <p className="warm-up-step tabular-nums" aria-live="polite">{position} of {position + upcoming.length}</p>
        <h2>{current.name}</h2>
      </div>
      <div className="warm-up-ring">
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle className="warm-up-ring-track" cx="110" cy="110" r="100" />
          <circle key={current.id} className="warm-up-ring-progress" cx="110" cy="110" r="100"
            pathLength="100" strokeDasharray="100" strokeDashoffset={100 * drillProgress / current.seconds} />
        </svg>
        <output className="tabular-nums" role="timer" aria-label="Time remaining">{clockText(Math.ceil(remaining))}</output>
      </div>
      <progress className="warm-up-session-progress" value={run.coveredSeconds + drillProgress} max={totalSeconds} aria-label="Warm-up progress" />
      <p role="status">{current.instruction}{current.sides && cue}</p>
    </div>
    <footer className="warm-up-controls">
      <Button onClick={pause}>{ticking ? 'Pause' : 'Resume'}</Button>
      <Button onClick={nextDrill}>Next drill <ArrowRight size={16} aria-hidden="true" /></Button>
    </footer>
  </Dialog>;
}
