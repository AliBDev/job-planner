/* Custom Remaps: who gets which push notification. Pure logic, no Firebase calls here (see index.js), so it can be tested.
   Keep MANAGERS and DEFAULTS in step with MANAGER_EMAILS and PUSH_DEFAULTS in index.html. */
const APP_URL = 'https://alibdev.github.io/job-planner/';
const MANAGERS = ['abhatti89@gmail.com', 'faisalcruk@gmail.com', 'mishkatcruk@gmail.com'];
/* What each manager hears about until they change it in the app (Team tab > Notifications). */
const DEFAULTS = { 'faisalcruk@gmail.com': { booked: true, status: true, paid: true } };
/* How managers are named in notifications (anyone not listed shows as the start of their email). */
const MANAGER_NAMES = { 'abhatti89@gmail.com': 'Ali', 'faisalcruk@gmail.com': 'Faisal', 'mishkatcruk@gmail.com': 'Mishkat' };
const BOOKING = ['booked', 'managerBooked', 'unitBooked'];
const STATUS = { booked: 'Booked', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' };
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const isManagerEmail = e => MANAGERS.includes(String(e || '').toLowerCase());

function niceDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return DAY[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
}
/* Second line of every notification: the reg and when, e.g. "AB12 CDE, Mon 7 Dec 09:30". */
function describe(j) {
  const reg = String(j.reg || '').trim();
  const when = [niceDate(j.date), j.start].filter(Boolean).join(' ');
  return [reg, when].filter(Boolean).join(', ');
}
const shortName = j => String(j.customerName || j.reg || 'Job').trim();

/* Who made this change? A uid, 'unit' (the workshop screen) or '' (unknown: send nothing). */
function writerOf(before, after) {
  if (!before) return after.createdBy === 'unit' ? 'unit' : (after.updatedBy || after.createdBy || '');
  if (after.statusBy === 'unit' && before.status !== after.status) return 'unit';
  return after.updatedBy || '';
}

/* Returns notifications to send: { to: {tech: uid} | {managers: event}, event, title, body, tag } */
function plan(ownerUid, jobId, before, after, writer) {
  const out = [];
  if (!after || !writer) return out;
  const id = (ownerUid || '') + '/' + jobId;
  const url = APP_URL + '#job=' + encodeURIComponent(id);
  const what = describe(after);
  const name = shortName(after);
  const by = writer.name || 'A technician';
  const add = (to, event, title, body) => out.push({ to, event, title, body, tag: id + ':' + event, url });

  if (!before) {
    if (ownerUid && !writer.unit && writer.uid !== ownerUid) add({ tech: ownerUid }, 'assigned', 'New job: ' + name, what);
    const genuine = after.createdBy === 'unit' || (after.createdBy && after.createdBy === after.updatedBy);
    if (genuine && (writer.unit || !writer.isManager)) add({ managers: 'booked' }, 'booked', (writer.unit ? 'Unit' : by) + ' booked: ' + name, what);
    if (genuine && writer.isManager && !writer.unit) {
      add({ managers: 'managerBooked', except: writer.uid }, 'managerBooked', by + ' booked: ' + name, what + (after.techName ? ', for ' + after.techName : ''));
    }
    if (genuine && after.type === 'unit') {
      add({ managers: 'unitBooked', except: writer.uid }, 'unitBooked', (writer.unit ? 'Booked at unit' : by + ' booked at unit') + ': ' + name, what);
    }
    return out;
  }
  if (writer.isManager) return out;
  const who = writer.unit ? 'Unit' : by;
  if (before.status !== after.status) {
    const label = (STATUS[after.status] || String(after.status || '')).toLowerCase();
    add({ managers: 'status' }, 'status', who + ': ' + name + ' ' + label, what);
  }
  if (!before.paid && after.paid) add({ managers: 'paid' }, 'paid', who + ': ' + name + ' paid', what);
  return out;
}

/* Does this person want this kind of notification? prefs = their push/{uid} events map. */
function wants(email, event, prefs, isTech) {
  if (prefs && typeof prefs[event] === 'boolean') return prefs[event];
  if (isTech) return true;
  const d = DEFAULTS[String(email || '').toLowerCase()];
  return !!(d && d[event]);
}

/* deps: emailOf(uid), nameOf(uid), uidByEmail(email), pushDoc(uid) -> {tokens, events}, send(note, tokens), */
async function handle(ownerUid, jobId, before, after, deps) {
  if (!after) return [];
  const wid = writerOf(before, after);
  if (!wid) return [];
  let writer;
  if (wid === 'unit') writer = { unit: true, uid: 'unit', isManager: false };
  else {
    const email = await deps.emailOf(wid);
    const mgr = isManagerEmail(email);
    writer = { uid: wid, isManager: mgr, name: mgr ? (MANAGER_NAMES[String(email).toLowerCase()] || String(email).split('@')[0]) : await deps.nameOf(wid, email) };
  }
  const notes = plan(ownerUid, jobId, before, after, writer);
  const sent = [];
  const gotBooking = new Set(); // one booking notification per person per job, even if two of their options match
  for (const n of notes) {
    const targets = [];
    if (n.to.tech) {
      const d = await deps.pushDoc(n.to.tech);
      if (d && wants('', n.event, d.events, true)) targets.push({ uid: n.to.tech, tokens: d.tokens || {} });
    } else {
      for (const email of MANAGERS) {
        const uid = await deps.uidByEmail(email);
        if (!uid || uid === n.to.except) continue;
        const d = await deps.pushDoc(uid);
        if (d && wants(email, n.event, d.events, false)) targets.push({ uid, tokens: d.tokens || {} });
      }
    }
    for (const t of targets) {
      if (BOOKING.includes(n.event)) { if (gotBooking.has(t.uid)) continue; gotBooking.add(t.uid); }
      const entries = Object.entries(t.tokens).filter(e => e[1]);
      if (entries.length) { await deps.send(n, t.uid, entries); sent.push({ uid: t.uid, event: n.event }); }
    }
  }
  return sent;
}

module.exports = { MANAGER_NAMES, plan, handle, writerOf, wants, describe, niceDate, isManagerEmail, MANAGERS, DEFAULTS, APP_URL };
