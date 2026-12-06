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
/* Calling messaging() lets the Firebase library show notifications that arrive in the background and open the link when tapped. */
firebase.messaging();
