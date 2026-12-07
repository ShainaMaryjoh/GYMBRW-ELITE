import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceWarmUp, remainingWarmUp, startWarmUp, toggleWarmUpPause, warmUpDrills } from '../src/warm-up.js';

const ids = drills => drills.map(drill => drill.id);

test('shared squat and calf drills appear once and retain their durations', () => {
  const drills = warmUpDrills(['goblet-squat', 'back-squat', 'calf-raise']);
  assert.deepEqual(ids(drills), ['ankle-rocks', 'leg-swings', 'easy-squats', 'easy-calf-raises']);
  assert.equal(drills.reduce((total, drill) => total + drill.seconds, 0), 98);
  assert.deepEqual(warmUpDrills(['unknown-exercise']), []);
});

test('exercise-specific prep stays in workout order, followed by rehearsals', () => {
  const drills = warmUpDrills(['plank', 'cable-curl', 'single-arm-cable-row', 'walking']);
  assert.deepEqual(ids(drills), ['cat-cow', 'elbow-bends', 'forearm-turns', 'upper-back-rotations',
    'shoulder-blade-squeezes', 'knee-down-plank', 'easy-walk']);
  assert.equal(drills.at(-2).seconds, 15);
  assert.equal(drills.at(-1).seconds, 90);
});

test('changes affect upcoming drills without restarting the current drill', () => {
  const initial = warmUpDrills(['goblet-squat']);
  const revised = warmUpDrills(['cable-curl']);
  const run = startWarmUp(initial[0], 1000);
  assert.equal(advanceWarmUp(run, revised, run.deadline - 1), run);
  const next = advanceWarmUp(run, revised, run.deadline);
  assert.equal(next.current.id, 'elbow-bends');
  assert.deepEqual(next.completed, ['ankle-rocks']);
  assert.equal(next.deadline, run.deadline + 25000);
});

test('a delayed tick catches up across drills and never repeats completed ones', () => {
  const drills = warmUpDrills(['goblet-squat']);
  const start = startWarmUp(drills[0], 0);
  const resumed = advanceWarmUp(start, drills, 52000);
  assert.equal(resumed.current.id, 'easy-squats');
  assert.equal(resumed.deadline - 52000, 21000);
  const finish = advanceWarmUp(resumed, drills, 73000);
  assert.equal(finish.current, null);
  assert.deepEqual(finish.completed, ids(drills));
});

test('an intentional pause freezes the ring and countdown until resumed', () => {
  const drills = warmUpDrills(['goblet-squat']);
  const active = startWarmUp(drills[0], 0);
  const paused = toggleWarmUpPause(active, 8000);
  assert.equal(remainingWarmUp(paused, 60000), 16);
  assert.equal(advanceWarmUp(paused, drills, 60000), paused);

  const resumed = toggleWarmUpPause(paused, 60000);
  assert.equal(remainingWarmUp(resumed, 61000), 15);
  const next = advanceWarmUp(resumed, drills, 76000);
  assert.equal(next.current.id, 'leg-swings');
  assert.equal(next.elapsedSeconds, 24);
});

test('Next drill preserves an intentional pause and records only elapsed time', () => {
  const drills = warmUpDrills(['goblet-squat']);
  const paused = toggleWarmUpPause(startWarmUp(drills[0], 0), 5000);
  const next = advanceWarmUp(paused, drills, 20000, { next: true });
  assert.equal(next.current.id, 'leg-swings');
  assert.equal(next.elapsedSeconds, 5);
  assert.equal(next.coveredSeconds, 24);
  assert.equal(remainingWarmUp(next, 60000), 24);
});
