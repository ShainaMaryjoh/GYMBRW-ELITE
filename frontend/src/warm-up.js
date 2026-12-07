const drills = {
  'cat-cow': { name: 'Cat–cow', seconds: 25, instruction: 'On hands and knees, slowly round and then gently arch your back.' },
  'rock-backs': { name: 'Hands-and-knees rock-backs', seconds: 25, instruction: 'On hands and knees, rock your hips toward your heels and come forward again.' },
  'ankle-rocks': { name: 'Ankle rocks', seconds: 24, sides: true, instruction: 'Keep your front heel down and gently move your knee forward over your toes.' },
  'leg-swings': { name: 'Front-to-back leg swings', seconds: 24, sides: true, instruction: 'Hold a support and gently swing one leg forward and back.' },
  'elbow-bends': { name: 'Unloaded elbow bends', seconds: 25, instruction: 'Keep your upper arms at your sides as you bend and straighten your elbows.' },
  'forearm-turns': { name: 'Palm-up and palm-down forearm turns', seconds: 25, instruction: 'With elbows bent at your sides, slowly turn your palms up and then down.' },
  'arm-circles': { name: 'Arm circles', seconds: 25, instruction: 'Circle your arms gently, starting small and reversing direction halfway.' },
  'chest-openers': { name: 'Dynamic chest openers', seconds: 25, instruction: 'Open your arms comfortably to the sides, then bring them together in front of you.' },
  'easy-squats': { name: 'Easy bodyweight squats', seconds: 25, rehearsal: true, instruction: 'Sit your hips back into a comfortable squat, then stand up without rushing.' },
  'upper-back-rotations': { name: 'Upper-back rotations', seconds: 25, instruction: 'Keep your hips steady and gently turn your chest from side to side.' },
  'shoulder-blade-squeezes': { name: 'Shoulder-blade squeezes', seconds: 25, instruction: 'With arms relaxed at your sides, gently draw your shoulder blades together and release.' },
  'wrist-bends': { name: 'Supported wrist bends', seconds: 24, sides: true, instruction: 'Support your forearm and slowly bend and straighten your wrist without weight.' },
  'hand-open-close': { name: 'Open and close the hands', seconds: 20, instruction: 'Spread your fingers, make a loose fist, then open your hands again.' },
  'knee-down-plank': { name: 'Knee-down plank rehearsal', seconds: 15, rehearsal: true, instruction: 'With knees down and elbows under your shoulders, gently brace and keep breathing.' },
  'pelvic-tilts': { name: 'Pelvic tilts', seconds: 25, instruction: 'Lie with knees bent and gently flatten your lower back, then relax it.' },
  'easy-bridges': { name: 'Easy short-range glute bridges', seconds: 25, rehearsal: true, instruction: 'With knees bent, raise your hips a short distance and lower them slowly.' },
  'wall-slides': { name: 'Wall slides', seconds: 25, instruction: 'Stand against a wall and slide your arms up and down within a comfortable range.' },
  'wrist-rocks': { name: 'Gentle wrist rocks', seconds: 25, instruction: 'With palms planted, shift a little weight toward your hands and then back.' },
  'wall-push-ups': { name: 'Wall push-ups', seconds: 25, rehearsal: true, instruction: 'Place your hands on a wall, bend your elbows, and gently press away.' },
  'shoulder-rolls': { name: 'Shoulder rolls', seconds: 25, instruction: 'Roll your shoulders in easy circles and reverse direction halfway.' },
  'easy-calf-raises': { name: 'Easy bodyweight calf raises', seconds: 25, rehearsal: true, instruction: 'Hold a support if needed, rise onto the balls of your feet, then lower slowly.' },
  'easy-walk': { name: 'Easy walking', seconds: 90, rehearsal: true, instruction: 'Start at an easy pace and gradually build to your planned walking pace.' },
  'ankle-pumps': { name: 'Ankle pumps', seconds: 25, instruction: 'While seated, gently point your toes and pull them back toward your shins.' },
  'supported-toe-lifts': { name: 'Gentle supported toe lifts', seconds: 25, rehearsal: true, instruction: 'Hold a support, keep your heels down, and lift and lower your toes.' },
};

const squatDrills = ['ankle-rocks', 'leg-swings', 'easy-squats'];
const rowDrills = ['upper-back-rotations', 'shoulder-blade-squeezes'];
const exerciseDrills = new Map(Object.entries({
  'bird-dog': ['cat-cow', 'rock-backs'],
  'bodyweight-squat': ['ankle-rocks', 'leg-swings'],
  'cable-curl': ['elbow-bends', 'forearm-turns'],
  'cable-fly': ['arm-circles', 'chest-openers'],
  'goblet-squat': squatDrills,
  'dumbbell-row': rowDrills,
  'dumbbell-wrist-curl': ['wrist-bends', 'hand-open-close'],
  plank: ['cat-cow', 'knee-down-plank'],
  'glute-bridge': ['pelvic-tilts', 'easy-bridges'],
  'back-squat': squatDrills,
  'barbell-press': ['arm-circles', 'chest-openers', 'wall-slides'],
  'push-up': ['arm-circles', 'wrist-rocks', 'wall-push-ups'],
  'band-row': rowDrills,
  'rope-pushdown': ['shoulder-rolls', 'elbow-bends'],
  'single-arm-cable-row': rowDrills,
  'calf-raise': ['ankle-rocks', 'easy-calf-raises'],
  walking: ['easy-walk'],
  'wall-tibialis-raise': ['ankle-pumps', 'supported-toe-lifts'],
}));

export function warmUpDrills(slugs = []) {
  const ids = new Set(slugs.flatMap(slug => exerciseDrills.get(slug) ?? []));
  return [...ids].map(id => ({ id, ...drills[id] }))
    .sort((first, second) => Number(Boolean(first.rehearsal)) - Number(Boolean(second.rehearsal)));
}

export function startWarmUp(first, now) {
  return { current: first, deadline: now + first.seconds * 1000, completed: [], coveredSeconds: 0, elapsedSeconds: 0, pausedAt: null };
}

export function remainingWarmUp(run, now) {
  return Math.max(0, Math.min(run.current.seconds, (run.deadline - (run.pausedAt ?? now)) / 1000));
}

export function toggleWarmUpPause(run, now) {
  if (!run.current) return run;
  if (run.pausedAt === null) return { ...run, pausedAt: now };
  return { ...run, pausedAt: null, deadline: run.deadline + now - run.pausedAt };
}

export function advanceWarmUp(run, suggestions, now, { next = false } = {}) {
  if (!run.current || (!next && (run.pausedAt !== null || now < run.deadline))) return run;

  const completed = [...run.completed, run.current.id];
  let deadline = next ? now : run.deadline;
  let coveredSeconds = run.coveredSeconds + run.current.seconds;
  let elapsedSeconds = run.elapsedSeconds + run.current.seconds - (next ? remainingWarmUp(run, now) : 0);
  for (const drill of suggestions) {
    if (completed.includes(drill.id)) continue;
    deadline += drill.seconds * 1000;
    if (now < deadline) {
      const pausedAt = run.pausedAt === null ? null : now;
      return { current: drill, deadline, completed, coveredSeconds, elapsedSeconds, pausedAt };
    }
    completed.push(drill.id);
    coveredSeconds += drill.seconds;
    elapsedSeconds += drill.seconds;
  }
  return { current: null, deadline, completed, coveredSeconds, elapsedSeconds, pausedAt: null };
}
