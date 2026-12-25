// Run with: node --test
const { test } = require('node:test');
const assert = require('node:assert');
const { createCounter } = require('./counter.js');

// Fake side-on body with a chosen elbow angle, hands on the floor.
function pose(angle, { standing = false, visibility = 1 } = {}) {
  const half = angle / 2 * Math.PI / 180, L = 0.15;
  const wrist = { x: 0.3, y: 0.8 };
  const elbow = { x: 0.3 + L * Math.cos(half), y: 0.8 - L * Math.sin(half) };
  const shoulder = { x: 0.3, y: 0.8 - 2 * L * Math.sin(half) };
  const hip = standing ? { x: 0.3, y: shoulder.y + 0.3 } : { x: 0.65, y: shoulder.y + 0.03 };
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  [[11, shoulder], [13, elbow], [15, wrist], [23, hip]].forEach(([i, p]) => lm[i] = { ...p, visibility });
  return lm;
}

// Moves smoothly between straight arms (170) and `low`, with camera jitter.
function run(c, reps, low, { fps = 15, repMs = 1500, t0 = 0, noise = 5, opts } = {}) {
  let r, t = t0;
  for (; t <= t0 + reps * repMs + 400; t += 1000 / fps) {
    const p = Math.min((t - t0) / repMs, reps);
    const a = low + (170 - low) * (1 + Math.cos(2 * Math.PI * p)) / 2 + Math.sin(t * 7.3) * noise;
    r = c.update(pose(a, opts), t, 1);
  }
  return { ...r, t };
}

test('counts 10 full push-ups, including on a slow phone', () => {
  for (const fps of [8, 15, 30]) assert.equal(run(createCounter(), 10, 75, { fps }).reps, 10, `${fps} fps`);
});
test('counts fast push-ups', () => assert.equal(run(createCounter(), 10, 70, { repMs: 900 }).reps, 10));
test('half reps are shallow, not counted', () => {
  const r = run(createCounter(), 5, 115, { noise: 2 });
  assert.equal(r.reps, 0); assert.equal(r.shallow, 5);
});
test('standing or badly seen arms do not count', () => {
  assert.equal(run(createCounter(), 5, 75, { opts: { standing: true } }).reps, 0);
  assert.equal(run(createCounter(), 5, 75, { opts: { visibility: 0.2 } }).reps, 0);
});
test('leaving the view keeps the count', () => {
  const c = createCounter();
  const a = run(c, 3, 75);
  for (let t = a.t; t < a.t + 3000; t += 66) c.update(null, t, 1);
  assert.equal(run(c, 2, 75, { t0: a.t + 3000 }).reps, 5);
});
test('just short of full depth is shallow', () => {
  const r = run(createCounter(), 5, 95, { noise: 3 });
  assert.equal(r.reps, 0); assert.equal(r.shallow, 5);
});
test('one shaky reading cannot turn a half rep into a full one', () => {
  const c = createCounter();
  let r;
  [170, 170, 140, 120, 105, 60, 105, 120, 140, 170, 170, 170].forEach((a, i) => r = c.update(pose(a), i * 100, 1));
  assert.equal(r.reps, 0); assert.equal(r.shallow, 1);
});
test('full reps still count at the stricter depth', () => {
  for (const fps of [8, 15, 30]) assert.equal(run(createCounter(), 10, 80, { fps, noise: 3 }).reps, 10, `${fps} fps`);
});
