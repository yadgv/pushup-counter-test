// Push-up counting rules. No camera or AI in here, so it can be tested alone.
// Landmarks are MediaPipe Pose points, x/y from 0 to 1, y pointing down.
const RULES = {
  up: 150,        // elbow angle that counts as arms straight
  down: 90,       // elbow angle that counts as low enough
  lowReadings: 2, // readings in a row at that depth, so one shaky reading can't pass a half rep
  dipStart: 130,  // bending past this and coming back up without reaching `down` is a shallow rep
  minVisible: 0.5,
  maxTilt: 45,    // shoulder-to-hip line must be within this many degrees of flat
  smoothMs: 60,
  minRepMs: 500,
  lostMs: 1000,   // out of view this long: get back into position first
};

const SIDES = [[11, 13, 15, 23], [12, 14, 16, 24]]; // shoulder, elbow, wrist, hip

function angleAt(a, b, c) {
  const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * 180 / Math.PI;
  return d > 180 ? 360 - d : d;
}

function createCounter(rules = RULES) {
  const s = { reps: 0, shallow: 0, depths: [], shallowDepths: [], phase: 'waiting', angle: null, side: null };
  let lastT = null, goodT = null, dipT = 0, lowest = 180, lowCount = 0;

  function notReady(t, message) {
    if (goodT === null || t - goodT > rules.lostMs) { s.phase = 'waiting'; s.angle = null; }
    return { ...s, event: null, message };
  }

  // aspect = video width / height, needed to get true angles from 0..1 coordinates
  function update(lm, t, aspect) {
    if (!lm) return notReady(t, "I can't see you");
    const vis = side => Math.min(...side.map(i => lm[i].visibility ?? 1));
    const side = vis(SIDES[0]) >= vis(SIDES[1]) ? SIDES[0] : SIDES[1];
    s.side = side;
    if (vis(side) < rules.minVisible) return notReady(t, 'Show your arm and hip, side-on');

    const [sh, el, wr, hip] = side.map(i => ({ x: lm[i].x * aspect, y: lm[i].y }));
    const tilt = Math.atan2(Math.abs(sh.y - hip.y), Math.abs(sh.x - hip.x)) * 180 / Math.PI;
    if (tilt > rules.maxTilt || wr.y < sh.y) return notReady(t, 'Get into push-up position');

    const raw = angleAt(sh, el, wr);
    const dt = lastT === null ? 0 : t - lastT;
    s.angle = s.angle === null ? raw : s.angle + (raw - s.angle) * (1 - Math.exp(-dt / rules.smoothMs));
    lastT = goodT = t;

    let event = null, message = '';
    if (s.phase === 'waiting') {
      message = 'Straighten your arms to start';
      if (s.angle > rules.up) { s.phase = 'up'; event = 'ready'; message = 'Go!'; }
    } else if (s.phase === 'up') {
      message = 'Down';
      if (s.angle < rules.dipStart) { s.phase = 'dipping'; dipT = t; lowest = s.angle; lowCount = 0; }
    }
    if (s.phase === 'dipping' || s.phase === 'low') {
      lowest = Math.min(lowest, s.angle);
      lowCount = s.angle <= rules.down ? lowCount + 1 : 0;
      if (s.phase === 'dipping' && lowCount >= rules.lowReadings) { s.phase = 'low'; event = 'low'; }
      message = s.phase === 'low' ? 'Up!' : 'Lower';
      if (s.angle > rules.up) {
        if (s.phase === 'low' && t - dipT >= rules.minRepMs) {
          s.reps++; s.depths.push(Math.round(lowest)); event = 'rep'; message = 'Good';
        } else if (s.phase === 'dipping') {
          s.shallow++; s.shallowDepths.push(Math.round(lowest)); event = 'shallow'; message = 'Go lower';
        }
        s.phase = 'up';
      }
    }
    return { ...s, event, message };
  }
  return { update };
}

if (typeof module !== 'undefined') module.exports = { createCounter, RULES };
