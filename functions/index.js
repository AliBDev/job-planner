/* Custom Remaps: sends push notifications when jobs change.
   Deploy with `firebase deploy --only functions` (see ../NOTIFICATIONS.md). */
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const { handle, APP_URL } = require('./notify');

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
        notification: { icon: APP_URL + 'icon-192.png', badge: APP_URL + 'icon-192.png', tag: n.tag }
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
