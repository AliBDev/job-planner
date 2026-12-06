# Push notifications: setup

The app registers each phone with Firebase Cloud Messaging. A Cloud Function in `functions/` watches the jobs and sends the notifications.

## Who gets what
| Event | Who is told |
|---|---|
| A job is given to a technician by someone else | That technician (they can switch it off) |
| A technician (or the workshop screen) books a job | Managers who have "books a job" on |
| Another manager books a job (never the person who booked it) | Managers who have "Another manager books a job" on. Off for everyone until they choose it |
| Anyone books a unit job (technician, manager or the workshop screen; never the person who booked it) | Managers who have "Anyone books a job at the unit" on. Off for everyone until they choose it |
| A technician changes a job's status (booked, in progress, done, cancelled) | Managers who have "changes a job's status" on |
| A technician marks a job as paid | Managers who have "marks a job as paid" on |

Faisal has all three on by default. The other managers start with all three off and can switch them on in Team > Notifications. Managers are never notified about their own changes. The defaults live in `functions/notify.js` (`DEFAULTS`) and `index.html` (`PUSH_DEFAULTS`); keep them in step.

## One-off setup
1. **Web Push key.** Firebase console > Project settings > Cloud Messaging > Web Push certificates > Generate key pair. Copy the key (public, not a secret) into `VAPID_KEY` in `index.html`. Until it is set, the Notifications card stays hidden.
2. **Region.** Firebase console > Firestore Database shows where the database lives. The function must run in a matching region. It is set in `functions/index.js` (`REGION`, default `europe-west2`, London).
3. **Rules.** Publish this block inside `match /databases/{database}/documents { ... }`:
   ```
   match /push/{uid} {
     allow read, write: if request.auth != null && request.auth.uid == uid && (isManager() || allowed());
   }
   ```
4. **Deploy the function** (needs the Blaze plan, already on). On a computer with Node 22 or newer:
   ```
   npm install -g firebase-tools
   firebase login
   cd functions && npm install && cd ..
   firebase deploy --only functions
   ```
   The first deploy asks to switch on a few Google services (Cloud Functions, Cloud Build, Artifact Registry, Eventarc). Say yes. If it fails straight after with a permissions message, wait five minutes and run it again.
5. **Each phone.** Open the app (on an iPhone, from the Home Screen icon, iOS 16.4 or later), then Team (managers) or My jobs (technicians) > **Turn on notifications**. Tap Allow. **Send a test** shows a local notification to check the phone displays them.

## Notes
- Cost: Cloud Functions includes 2 million runs a month free, and this uses a few hundred. Push messages themselves are free.
- Notifications only fire for changes made by the new version of the app (it records who made each change in `updatedBy`, `createdBy` and `statusBy`). Changes from an old, cached copy of the app send nothing.
- Failed or expired phone tokens are removed automatically.
- Logs: Firebase console > Functions > Logs.
- Tests: `cd functions && npm test`.
