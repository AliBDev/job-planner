/* Custom Remaps: sends push notifications when jobs change.
   Deploy with `firebase deploy --only functions` (see ../NOTIFICATIONS.md). */
const { onDocumentWritten, onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const { handle, APP_URL } = require('./notify');
const disclaimer = require('./disclaimer');

admin.initializeApp();
/* Must match where the Firestore database lives (Firebase console > Firestore > Data shows the location). */
const REGION = process.env.FUNCTION_REGION || 'europe-west2';
setGlobalOptions({ region: REGION, maxInstances: 5 });

const db = admin.firestore();
const emails = new Map();
const uids = new Map();

const deps = {
  emailOf: async uid => {
    if (emails.has(uid)) return emails.get(uid);
    let e = '';
    try { e = (await admin.auth().getUser(uid)).email || ''; } catch (err) { /* unknown user */ }
    emails.set(uid, e);
    return e;
  },
  nameOf: async (uid, email) => {
    try {
      const s = await db.doc('crew/' + uid).get();
      const n = s.exists && s.data().name;
      if (n) return String(n);
    } catch (err) { /* fall through */ }
    return String(email || 'A technician').split('@')[0];
  },
  uidByEmail: async email => {
    if (uids.has(email)) return uids.get(email);
    let u = '';
    try { u = (await admin.auth().getUserByEmail(email)).uid; } catch (err) { /* never signed in */ }
    uids.set(email, u);
    return u;
  },
  pushDoc: async uid => {
    const s = await db.doc('push/' + uid).get();
    return s.exists ? s.data() : null;
  },
  send: async (n, uid, entries) => {
    const res = await admin.messaging().sendEachForMulticast({
      tokens: entries.map(e => e[1]),
      notification: { title: n.title, body: n.body },
      data: { url: n.url, event: n.event },
      webpush: {
        headers: { Urgency: 'high' },
        fcmOptions: { link: n.url },
        notification: { icon: APP_URL + 'icon-192.png', badge: APP_URL + 'badge-96.png', tag: n.tag }
      }
    });
    const dead = {};
    res.responses.forEach((r, i) => {
      const code = r.error && r.error.code;
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        dead['tokens.' + entries[i][0]] = admin.firestore.FieldValue.delete();
      } else if (r.error) logger.warn('push failed', code);
    });
    if (Object.keys(dead).length) await db.doc('push/' + uid).update(dead).catch(() => {});
  }
};

const run = (owner, id, event) => handle(
  owner, id,
  event.data.before.exists ? event.data.before.data() : null,
  event.data.after.exists ? event.data.after.data() : null,
  deps
).catch(err => logger.error('notify failed', err));

/* jobs given to a technician */
exports.notifyCrewJob = onDocumentWritten('crew/{uid}/jobs/{id}', e => run(e.params.uid, e.params.id, e));
/* jobs not given to anyone yet (office / unit) */
exports.notifyBoardJob = onDocumentWritten('board/main/jobs/{id}', e => run('', e.params.id, e));

/* ---------- booking email with the terms (sent once, when a job is created) ----------
   Needs the RESEND_API_KEY secret and a verified sending domain: see ../EMAIL.md */
const RESEND_API_KEY = defineSecret('RESEND_API_KEY');
const MAIL_FROM = defineString('MAIL_FROM', { default: 'Custom Remaps UK <bookings@customremapsuk.com>' });
const MAIL_REPLY_TO = defineString('MAIL_REPLY_TO', { default: '' });

const mailDeps = {
  claim: async (id, doc) => {
    try { await db.doc('mailLog/' + id).create(doc); return true; } catch (err) { return false; }   /* already handled: a retry or a second trigger */
  },
  finish: (id, patch) => db.doc('mailLog/' + id).set(patch, { merge: true }),
  mail: async msg => {
    const body = { from: MAIL_FROM.value(), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html };
    if (MAIL_REPLY_TO.value()) body.reply_to = MAIL_REPLY_TO.value();
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + RESEND_API_KEY.value(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Resend ' + r.status + ': ' + (j.message || j.name || 'failed'));
    return j;
  }
};
const sendTerms = e => disclaimer.handleCreated(e.params.id, e.data && e.data.data(), mailDeps)
  .then(r => logger.info('terms email ' + r + ' for job ' + e.params.id))
  .catch(err => logger.error('terms email crashed', err));

exports.emailTermsCrewJob = onDocumentCreated({ document: 'crew/{uid}/jobs/{id}', secrets: [RESEND_API_KEY] }, sendTerms);
exports.emailTermsBoardJob = onDocumentCreated({ document: 'board/main/jobs/{id}', secrets: [RESEND_API_KEY] }, sendTerms);
