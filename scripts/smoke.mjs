import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base = process.env.SMOKE_ORIGIN || 'http://127.0.0.1:5173';
const stamp = Date.now();
const password = 'Gymbrw-test-' + randomUUID();

export function client() {
  let cookie = '';
  let csrf;
  return async (path, { method = 'GET', body, status = 200, withCsrf = true, binary = false } = {}) => {
    const exchange = async (target, init) => {
      const response = await fetch(base + '/api' + target, { ...init, headers: { ...init.headers, ...(cookie && { Cookie: cookie }) } });
      for (const value of response.headers.getSetCookie()) cookie = value.split(';')[0];
      return response;
    };
    if (method !== 'GET' && withCsrf && !csrf) csrf = await (await exchange('/auth/csrf', {})).json();
    const headers = method !== 'GET' && withCsrf ? { [csrf.header]: csrf.token } : {};
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const result = await exchange(path, { method, headers, body: body === undefined || isForm ? body : JSON.stringify(body) });
    if (['/auth/signin', '/auth/signup', '/auth/signout'].includes(path)) csrf = undefined;
    if (binary && result.status === status) return new Uint8Array(await result.arrayBuffer());
    const payload = await result.text();
    assert.equal(result.status, status, method + ' ' + path + ' ' + payload);
    return payload ? JSON.parse(payload) : undefined;
  };
}

const member = client();
const email = 'smoke-' + stamp + '@example.test';
await member('/today', { status: 401 });
await member('/auth/signup', { method: 'POST', status: 403, withCsrf: false, body: {} });
const user = await member('/auth/signup', { method: 'POST', status: 201, body: { fullName: 'Smoke Tester', email, password } });
await member('/auth/signout', { method: 'POST', status: 204 });
assert.equal((await member('/auth/signin', { method: 'POST', body: { email, password } })).id, user.id);
await member('/profile', { method: 'PUT', body: {
  experience: 'INTERMEDIATE', gender: 'Prefer not to say', height: 175, weight: 74, context: 'GYM', minutes: 30,
  days: [1, 3, 5], equipment: ['BARBELL'], goal: 'STRENGTH', target: 3, weeklyTarget: 2,
} });
const { date } = await member('/today');
const suggested = await member('/routines/suggestion?context=GYM&minutes=30');
assert.ok(suggested.exercises.length >= 3);
const routine = await member('/routines', { method: 'POST', body: { ...suggested, exercises: suggested.exercises.map(e => e.id) } });
const session = await member('/sessions', { method: 'POST', body: { routineId: routine.id, date } });
const workout = await member('/workouts', { method: 'POST', body: { sessionId: session.id } });
assert.equal((await member('/today')).active.id, workout.id);
const set = randomUUID();
const setPath = '/workouts/' + workout.id + '/sets/' + set;
const setData = { actionId: randomUUID(), exercise: workout.exercises[0].id, reps: 8, weight: 45, effort: 7, duration: 0, working: true, notes: 'Smoke test' };
assert.equal((await member(setPath, { method: 'PUT', body: setData })).duplicate, false);
assert.equal((await member(setPath, { method: 'PUT', body: setData })).duplicate, true);
const completePath = '/workouts/' + workout.id + '/complete';
const complete = () => member(completePath, { method: 'POST', body: { date, notes: 'Completed successfully' } });
const completions = await Promise.all([complete(), complete()]);
const finished = completions.find(result => !result.already_completed);
assert.equal(completions.filter(result => result.already_completed).length, 1);
assert.equal(finished.state, 'COMPLETED');
assert.equal(finished.award.state, 'PENDING');
assert.equal(finished.records.length, 1);
assert.equal((await complete()).already_completed, true);
assert.equal((await member('/today')).weekly_count, 1);
assert.equal((await member('/workouts/' + workout.id)).exercises[0].sets.length, 1);
console.log('Passed account, assessment, schedule, start/resume, duplicate sync, completion retry, PR, pending XP, and reload.');

if (process.argv.includes('--first-flow')) process.exit(0);

const previousDate = new Date(date + 'T12:00:00Z');
previousDate.setUTCDate(previousDate.getUTCDate() - 1);
const yesterday = previousDate.toISOString().slice(0, 10);
const range = '/analytics?from=' + yesterday + '&to=' + date;
const day = date => member('/calendar/day?date=' + date);
assert.equal((await member(range)).changes.find(row => row.metric === 'waist_cm').count, 0);
await member('/measurements', { method: 'POST', body: { date: yesterday, weight: 74, waist: 84 } });
assert.equal((await member(range)).changes.find(row => row.metric === 'waist_cm').count, 1);
await member('/measurements', { method: 'POST', body: { date, weight: 73, waist: 82 } });
assert.equal((await member(range)).changes.find(row => row.metric === 'waist_cm').delta, -2);
const month = await member('/analytics/months?first=2000-01&last=' + date.slice(0, 7) + '&year=' + date.slice(0, 4));
assert.equal(month.first.scheduled, 0);
assert.equal(month.first.consistency, null);
assert.equal(month.last.completed, 1);

const photos = [];
const png = await readFile(new URL('../frontend/public/logo.png', import.meta.url));
for (const taken of [yesterday, date]) {
  const body = new FormData();
  body.append('photo', new Blob([JSON.stringify({ date: taken, angle: 'FRONT', notes: 'Smoke test' })], { type: 'application/json' }));
  body.append('file', new Blob([png], { type: 'image/png' }), 'check-in.png');
  photos.push((await member('/photos', { method: 'POST', body })).id);
}
const compare = await member('/calendar/compare?first=' + yesterday + '&last=' + date);
assert.equal(compare.first.photos[0].id, photos[0]);
assert.equal(compare.last.photos[0].id, photos[1]);
assert.equal(compare.last.measurements[0].waist_cm, 82);
assert.equal((await member('/photos/' + photos[0] + '/file', { binary: true })).length, png.length);
const other = client();
await other('/auth/signup', { method: 'POST', status: 201, body: { fullName: 'Other Member', email: 'other-' + stamp + '@example.test', password } });
await other('/photos/' + photos[0] + '/file', { status: 404 });
await other('/photos/' + photos[0], { method: 'DELETE', status: 404 });
assert.equal((await other('/calendar/compare?first=' + yesterday + '&last=' + date)).last.photos.length, 0);
await other('/workouts/' + workout.id, { status: 404 });
await member('/photos/' + photos[1], { method: 'PATCH', body: { date, angle: 'SIDE', notes: 'Updated' } });
assert.equal((await day(date)).photos[0].angle, 'SIDE');
await member('/photos/' + photos[1], { method: 'DELETE' });
assert.equal((await day(date)).photos.length, 0);
assert.equal((await day(yesterday)).photos.length, 1);

await member('/reviews', { status: 403 });
await member('/equipment/UNKNOWN', { status: 404 });
const machine = await member('/equipment/DACS-001');
assert.deepEqual(machine.exercises.map(item => item.name).sort(), ['Cable Biceps Curl', 'Cable Chest Fly', 'Rope Triceps Pushdown', 'Single-Arm Cable Row']);
await member('/routines/' + routine.id + '/exercises', { method: 'POST', body: { exerciseId: machine.exercises[0].id } });
assert.ok((await member('/routines')).find(item => item.id === routine.id).exercises.some(item => item.id === machine.exercises[0].id));
const second = await member('/workouts', { method: 'POST', body: { title: 'Independent workout' } });
await member('/workouts/' + second.id + '/exercises', { method: 'POST', body: { exerciseId: machine.exercises[0].id } });
const placeholder = (await member('/workouts/' + second.id)).exercises[0].id;
await member('/workouts/' + second.id + '/exercises', { method: 'POST', body: { exerciseId: workout.exercises[0].exercise_id, replace: placeholder } });
await member('/workouts/' + second.id + '/sets/' + randomUUID(), { method: 'PUT', body: {
  ...setData, actionId: randomUUID(), exercise: placeholder, weight: 60,
} });
await member('/workouts/' + second.id + '/complete', { method: 'POST', body: { date, notes: '' } });
assert.equal((await day(date)).workouts.length, 2);
const catalog = await member('/recovery?days=7');
assert.ok(catalog.some(item => item.direct >= 2 && item.logs.length >= 2));
await member('/workouts/' + second.id, { method: 'PATCH', body: { date: yesterday, notes: 'Backdated' } });
assert.equal((await day(date)).workouts[0].records, 0);
assert.equal((await day(yesterday)).workouts[0].records, 1);
await member('/workouts/' + second.id, { method: 'DELETE' });
assert.equal((await day(yesterday)).workouts.length, 0);
assert.equal((await day(date)).workouts[0].records, 1);

assert.equal((await member('/leaderboards?category=TRAINING')).some(item => item.id === user.id), false);
const quests = await member('/quests');
const quest = quests[0];
assert.ok(quests.some(q => q.recurrence === 'WEEKLY' && q.quest_code === 'WEEKLY_SQUAT' && q.target === 120));
const questBody = { progress: quest.target, target: quest.target };
const reward = await member('/quests/' + quest.id, { method: 'PUT', body: questBody });
assert.equal(reward.amount, quest.reward);
assert.equal((await member('/quests/' + quest.id, { method: 'PUT', body: questBody })).already_awarded, true);
assert.ok((await member('/notifications')).some(item => item.event_key === 'quest:' + quest.id));

if (process.env.SMOKE_REVIEWER_PASSWORD) {
  const reviewer = client();
  await reviewer('/auth/signin', { method: 'POST', body: { email: 'reviewer@gymbrw.test', password: process.env.SMOKE_REVIEWER_PASSWORD } });
  assert.ok((await reviewer('/reviews')).some(item => item.workout_id === workout.id && item.status === 'PENDING'));
  await reviewer('/reviews/' + workout.id, { method: 'PATCH', body: { decision: 'APPROVED' } });
  assert.equal((await member('/leaderboards?category=TRAINING')).find(item => item.id === user.id).xp, 50);
  for (const q of quests.slice(1).filter(q => q.recurrence === 'DAILY')) await member('/quests/' + q.id, { method: 'PUT', body: { progress: q.target } });
  for (let i = 0; i < 2; i++) {
    const extra = await member('/workouts', { method: 'POST', body: { title: 'Cap check ' + (i + 1) } });
    await member('/workouts/' + extra.id + '/exercises', { method: 'POST', body: { exerciseId: machine.exercises[0].id } });
    const active = await member('/workouts/' + extra.id);
    await member('/workouts/' + extra.id + '/sets/' + randomUUID(), { method: 'PUT',
      body: { ...setData, actionId: randomUUID(), exercise: active.exercises[0].id } });
    await member('/workouts/' + extra.id + '/complete', { method: 'POST', body: { date, notes: '' } });
    await reviewer('/reviews/' + extra.id, { method: 'PATCH', body: { decision: 'APPROVED' } });
    const refreshed = await member('/workouts/' + extra.id);
    assert.equal(refreshed.award.amount, i === 0 ? 10 : 0);
    assert.equal(refreshed.award.state, i === 0 ? 'AWARDED' : 'CAPPED');
    assert.equal((await member('/profile')).rank.xp, 150);
  }
  const challenge = quests.find(q => q.recurrence === 'WEEKLY');
  assert.equal((await member('/quests/' + challenge.id, { method: 'PUT', body: { progress: challenge.target } })).state, 'CAPPED');
  console.log('Passed reviewer approval, pending XP exclusion, partial cap, and cap reached.');
}
console.log('Passed analytics baselines and comparisons, photo ownership and deletion, same-date workouts, PR rebuild, QR lookup, substitution, and quest retry.');

if (process.env.SMOKE_RESET_OUTBOX) {
  await member('/auth/forgot', { method: 'POST', status: 204, body: { email } });
  const resetLink = await readFile(process.env.SMOKE_RESET_OUTBOX + '/' + user.id + '.txt', 'utf8');
  const token = new URL(resetLink.trim()).searchParams.get('token');
  const recoveryClient = client();
  const newPassword = 'Gymbrw-reset-' + randomUUID();
  await recoveryClient('/auth/reset', { method: 'POST', status: 204, body: { token, password: newPassword } });
  await member('/auth/me', { status: 401 });
  await recoveryClient('/auth/reset', { method: 'POST', status: 400, body: { token, password: newPassword } });
  await recoveryClient('/auth/signin', { method: 'POST', status: 401, body: { email, password } });
  assert.equal((await recoveryClient('/auth/signin', { method: 'POST', body: { email, password: newPassword } })).id, user.id);
  console.log('Passed password recovery, one-time token, and session invalidation.');
}
