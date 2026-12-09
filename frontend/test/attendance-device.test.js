import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceMatches, readFaceEnrollment, removeFaceEnrollment, saveFaceEnrollment } from '../src/attendance-device.js';

const descriptor = (value = .1) => Array(128).fill(value);

function testStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('compares only well-formed face templates within the match threshold', () => {
  const reference = descriptor(0);
  assert.equal(faceMatches(reference, new Float32Array(reference)), true);
  assert.equal(faceMatches(reference, [0.5, ...reference.slice(1)]), true);
  assert.equal(faceMatches(reference, [0.51, ...reference.slice(1)]), false);
  assert.equal(faceMatches(reference, [NaN, ...reference.slice(1)]), false);
  assert.equal(faceMatches(reference, [Infinity, ...reference.slice(1)]), false);
  assert.equal(faceMatches(reference, Array(128)), false);
  assert.equal(faceMatches(reference, reference.slice(1)), false);
  assert.equal(faceMatches(null, reference), false);
});

test('browser enrollment is isolated by account, stores only the template, and can be deleted', () => {
  const storage = testStorage();
  const first = descriptor(.1);
  const second = descriptor(.2);
  saveFaceEnrollment(storage, 10, first);
  saveFaceEnrollment(storage, 20, second);
  assert.deepEqual(readFaceEnrollment(storage, 10), first);
  assert.deepEqual(readFaceEnrollment(storage, 20), second);
  assert.throws(() => saveFaceEnrollment(storage, 10, { pixels: [] }));
  assert.deepEqual(readFaceEnrollment(storage, 10), first);
  removeFaceEnrollment(storage, 10);
  assert.equal(readFaceEnrollment(storage, 10), null);
  assert.deepEqual(readFaceEnrollment(storage, 20), second);
});

test('corrupt or stale enrollment is ignored', () => {
  assert.equal(readFaceEnrollment({ getItem: () => '{broken-json' }, 10), null);
  assert.equal(readFaceEnrollment({ getItem: () => '[0, 1]' }, 10), null);
  assert.equal(readFaceEnrollment({ getItem: () => null }, 10), null);
});
