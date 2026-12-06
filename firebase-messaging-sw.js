/* Custom Remaps: receives push notifications while the app is closed.
   The notification itself (title, text, link) is built by the Cloud Function in functions/. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey:'AIzaSyCBji61-6jFfBnClAhg82d9jJH4r8Z72is',
  authDomain:'custom-remaps-planner.firebaseapp.com',
  projectId:'custom-remaps-planner',
  storageBucket:'custom-remaps-planner.firebasestorage.app',
  messagingSenderId:'455965997923',
  appId:'1:455965997923:web:dffd422d8b6a82655f7156'
});
/* Tapping a notification: bring the app to the front and open the job, or open the app if it isn't running.
   This is registered before the Firebase library's own handler and stops it, so the behaviour is the same on every phone. */
self.addEventListener('notificationclick', event => {
  event.stopImmediatePropagation();
  event.notification.close();
  const d = event.notification.data || {};
  const fm = d.FCM_MSG || {};
  const scope = self.registration.scope;
  const url = (fm.fcmOptions && fm.fcmOptions.link) || (fm.data && fm.data.url) || d.url || scope;
  event.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of wins) {
      if (c.url.indexOf(scope) !== 0) continue;
      try { await c.focus(); } catch (e) { /* ignore */ }
      if (c.url !== url && 'navigate' in c) { try { await c.navigate(url); } catch (e) { /* ignore */ } }
      return;
    }
    await clients.openWindow(url);
  })());
});
/* Calling messaging() lets the Firebase library show notifications that arrive in the background and open the link when tapped. */
firebase.messaging();
