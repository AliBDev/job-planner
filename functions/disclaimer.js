/* The booking email with the terms the customer agrees to. Pure functions plus one handler, so it is easy to test. */
const COMPANY = 'Custom Remaps UK';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());

/* The wording. Edit here; keep each point to one short paragraph. */
const TERMS = [
  ['Your vehicle and the law', 'Software changes alter how the engine, gearbox and emissions systems behave. You are responsible for making sure the vehicle is used lawfully and stays roadworthy and compliant (including MOT and emissions rules) for the way you use it.'],
  ['Insurance', 'You must tell your insurer about any modification. If you do not, your cover may be affected.'],
  ['Warranty', 'Changes to the software may affect your manufacturer, dealer or extended warranty.'],
  ['Condition of the vehicle', 'We are not responsible for faults that were already there. If we find a problem while working on the vehicle we will tell you before doing anything further, and any extra repair is at extra cost. Where possible we save a copy of your original software before making changes.'],
  ['Results', 'Any performance or economy figures we mention are estimates, not guarantees. Results depend on the condition of the vehicle, the fuel used and how it is driven.'],
  ['Our liability', 'Nothing in these terms limits our liability for death or personal injury caused by our negligence, or for anything the law does not allow us to limit. Otherwise our liability is limited to the price you paid for the work.'],
  ['Changes and cancellations', 'If you need to change or cancel your booking, reply to this email or call us as early as you can.']
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = d => {
  const t = new Date(String(d || '') + 'T12:00:00Z');
  return isNaN(t) ? String(d || '') : DAYS[t.getUTCDay()] + ' ' + t.getUTCDate() + ' ' + MONTHS[t.getUTCMonth()] + ' ' + t.getUTCFullYear();
};
const firstName = n => { const f = String(n || '').trim().split(/\s+/)[0]; return f ? f.charAt(0).toUpperCase() + f.slice(1) : ''; };

function build(job) {
  const when = longDate(job.date) + (job.start ? ' at ' + job.start : '');
  const where = job.type === 'mobile' ? (job.address ? 'At: ' + String(job.address).replace(/\s*\n\s*/g, ', ') : '') : 'At our workshop';
  const rows = [['When', when], ['Vehicle', [job.reg, job.vehicle].filter(Boolean).join(' ')], ['Work', job.service], ['', where]].filter(r => r[1]);
  const hi = firstName(job.customerName) ? 'Hi ' + firstName(job.customerName) + ',' : 'Hello,';
  const subject = 'Your booking with ' + COMPANY + (job.date ? ' - ' + longDate(job.date) : '');
  const intro = 'Thanks for booking with ' + COMPANY + '. Here are your booking details, and the terms that apply to the work. Please read them before your appointment.';
  const closing = 'By bringing your vehicle to us, or letting us start the work, you confirm that you have read and accept these terms. If anything is wrong or you have a question, just reply to this email.';
  const text = [hi, '', intro, '', ...rows.map(r => (r[0] ? r[0] + ': ' : '') + r[1]), '', 'TERMS', '', ...TERMS.map((t, i) => (i + 1) + '. ' + t[0] + '\n' + t[1] + '\n'), closing, '', COMPANY].join('\n');
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1f26;max-width:560px">' +
    '<p>' + esc(hi) + '</p><p>' + esc(intro) + '</p>' +
    '<table style="border-collapse:collapse;margin:12px 0">' + rows.map(r => '<tr><td style="padding:4px 14px 4px 0;color:#5b6570;vertical-align:top">' + esc(r[0]) + '</td><td style="padding:4px 0"><b>' + esc(r[1]) + '</b></td></tr>').join('') + '</table>' +
    '<h3 style="margin:22px 0 6px;font-size:16px">Terms</h3>' +
    TERMS.map((t, i) => '<p style="margin:10px 0"><b>' + (i + 1) + '. ' + esc(t[0]) + '</b><br>' + esc(t[1]) + '</p>').join('') +
    '<p style="margin-top:18px">' + esc(closing) + '</p><p style="margin-top:18px">' + esc(COMPANY) + '</p></div>';
  return { subject, text, html };
}

/* Who gets one: a valid email, not a known client, not cancelled, not a demo job. */
function shouldSend(job) {
  if (!job || !validEmail(job.email)) return false;
  if (job.knownClient === true || job.status === 'cancelled') return false;
  if (/\(example\)/i.test(String(job.customerName || ''))) return false;
  return true;
}

/* deps: claim(id, doc) -> true if this job has not been handled yet; finish(id, patch); mail(msg) -> {id} */
async function handleCreated(id, job, deps) {
  if (!shouldSend(job)) return 'skipped';
  const to = String(job.email).trim();
  if (!(await deps.claim(id, { to, status: 'sending', at: Date.now() }))) return 'duplicate';
  try {
    const m = build(job);
    const r = await deps.mail({ to, subject: m.subject, text: m.text, html: m.html });
    await deps.finish(id, { status: 'sent', providerId: (r && r.id) || '', sentAt: Date.now() });
    return 'sent';
  } catch (err) {
    await deps.finish(id, { status: 'failed', error: String(err && err.message || err).slice(0, 300), failedAt: Date.now() });
    return 'failed';
  }
}

module.exports = { build, shouldSend, handleCreated, validEmail, TERMS, COMPANY };
