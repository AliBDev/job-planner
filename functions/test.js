const assert = require('assert');
const { handle, plan, writerOf, wants, MANAGERS, DEFAULTS } = require('./notify');
const FAISAL = Object.keys(DEFAULTS)[0];            // the manager who hears about everything by default
const OTHER = MANAGERS.find(m => m !== FAISAL);     // a manager with nothing on by default
const users = { m1: OTHER, f: FAISAL, t1: 'tech1@x.com', t2: 'tech2@x.com' };
const names = { t1: 'Dan', t2: 'Sam' };
const prefs = { f: { tokens: { a: 'tokF' } }, m1: { tokens: { a: 'tokM' } }, t1: { tokens: { a: 'tok1' } }, t2: { tokens: { a: 'tok2' }, events: { assigned: false } } };
function mk(over) {
  const sent = [];
  const deps = Object.assign({
    emailOf: async u => users[u] || '', nameOf: async u => names[u] || 'X', uidByEmail: async e => Object.keys(users).find(k => users[k] === e) || '',
    pushDoc: async u => prefs[u] || null, send: async (n, uid, ent) => sent.push([uid, n.event, n.title, n.body])
  }, over);
  return { deps, sent };
}
const job = { customerName: 'Adam VW', reg: 'AB12CDE', date: '2026-12-07', start: '09:30', status: 'booked', paid: false };
(async () => {
  let t = mk();
  // manager gives t1 a job: only t1 told, nobody else
  await handle('t1', 'j1', null, Object.assign({}, job, { createdBy: 'm1', updatedBy: 'm1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => [s[0], s[1]]), [['t1', 'assigned']]);
  assert.match(t.sent[0][3], /Adam VW \(AB12CDE\), Mon 7 Dec, 09:30/);
  // tech books own job: Faisal told (not Ali: default off), tech not told
  t = mk();
  await handle('t1', 'j1', null, Object.assign({}, job, { createdBy: 't1', updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => [s[0], s[1]]), [['f', 'booked']]);
  assert.match(t.sent[0][3], /^Dan booked/);
  // tech logs unassigned unit job (board/main/jobs): Faisal told
  t = mk();
  await handle('', 'j2', null, Object.assign({}, job, { createdBy: 't2', updatedBy: 't2' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => s[1]), ['booked']);
  assert.match(t.sent[0][3], /^Sam booked/);
  // manager moves a job to a tech (creation by someone else, createdBy differs): tech told, no 'booked'
  t = mk();
  await handle('t2', 'j3', null, Object.assign({}, job, { createdBy: 't1', updatedBy: 'm1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => [s[0], s[1]]), []);  // t2 has assigned=false
  // tech takes over: no self-notification, no booked
  t = mk();
  await handle('t1', 'j3', null, Object.assign({}, job, { createdBy: 'm1', updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent, []);
  // status change by tech
  t = mk();
  await handle('t1', 'j1', job, Object.assign({}, job, { status: 'in_progress', updatedBy: 't1', statusBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => [s[0], s[1], s[2]]), [['f', 'status', 'In progress: Adam VW']]);
  // status change by a manager: nothing
  t = mk();
  await handle('t1', 'j1', job, Object.assign({}, job, { status: 'done', updatedBy: 'm1' }), t.deps);
  assert.deepStrictEqual(t.sent, []);
  // paid by tech
  t = mk();
  await handle('t1', 'j1', job, Object.assign({}, job, { paid: true, updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => s[1]), ['paid']);
  // status and paid together: two notifications
  t = mk();
  await handle('t1', 'j1', job, Object.assign({}, job, { status: 'done', paid: true, updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => s[1]).sort(), ['paid', 'status']);
  // unit screen status change
  t = mk();
  await handle('', 'j2', job, Object.assign({}, job, { status: 'done', statusBy: 'unit', updatedBy: 't1' }), t.deps);
  assert.match(t.sent[0][3], /^Adam VW \(AB12CDE\), Mon 7 Dec, 09:30 marked as done at the unit$/);
  // stale statusBy:'unit' but tech changed it (statusBy now tech): attributed to tech
  t = mk();
  await handle('t1', 'j1', Object.assign({}, job, { statusBy: 'unit' }), Object.assign({}, job, { status: 'done', updatedBy: 't1', statusBy: 't1' }), t.deps);
  assert.match(t.sent[0][3], /^Dan marked/);
  // unit screen booking
  t = mk();
  await handle('', 'j4', null, Object.assign({}, job, { createdBy: 'unit' }), t.deps);
  assert.match(t.sent[0][3], /^Adam VW \(AB12CDE\), Mon 7 Dec, 09:30 booked at the unit$/);
  // unrelated edits and unknown writers send nothing
  t = mk();
  await handle('t1', 'j1', job, Object.assign({}, job, { notes: 'x', updatedBy: 't1' }), t.deps);
  await handle('t1', 'j1', job, Object.assign({}, job, { status: 'done' }), t.deps);   // old app, no updatedBy
  await handle('t1', 'j1', job, null, t.deps);                                          // deleted
  assert.deepStrictEqual(t.sent, []);
  // a manager who switched an event on gets it; Faisal who switched booked off does not
  prefs.m1.events = { booked: true };
  prefs.f.events = { booked: false };
  t = mk();
  await handle('t1', 'j1', null, Object.assign({}, job, { createdBy: 't1', updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => s[0]), ['m1']);
  // person with no token saved gets nothing
  delete prefs.m1; delete prefs.f.events;
  t = mk();
  await handle('t1', 'j1', null, Object.assign({}, job, { createdBy: 't1', updatedBy: 't1' }), t.deps);
  assert.deepStrictEqual(t.sent.map(s => s[0]), ['f']);
  assert.strictEqual(wants(FAISAL, 'paid', undefined, false), true);
  assert.strictEqual(wants(OTHER, 'paid', undefined, false), false);
  console.log('all notification tests passed');
})().catch(e => { console.error(e); process.exit(1); });
