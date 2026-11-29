// PWA + Firebase Cloud Messaging service worker
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

let fcmReady = false;
let cachedLogoUrl = '';

function absUrl(path, origin) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${origin || self.location.origin}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function loadBranding() {
  if (cachedLogoUrl) return cachedLogoUrl;
  try {
    const res = await fetch('/api/settings');
    const data = await res.json();
    const logo = data?.settings?.app_logo_url;
    cachedLogoUrl = absUrl(logo, self.location.origin) || `${self.location.origin}/icon`;
  } catch {
    cachedLogoUrl = `${self.location.origin}/icon`;
  }
  return cachedLogoUrl;
}

function payloadFromFcm(fcmPayload) {
  const d = fcmPayload?.data || {};
  const n = fcmPayload?.notification || {};
  const fallbackIcon = cachedLogoUrl || `${self.location.origin}/icon`;
  return {
    title: d.title || n.title || 'Notification',
    body: d.body || n.body || '',
    icon: d.icon || n.icon || fallbackIcon,
    image: d.image || n.image || undefined,
    data: {
      url: d.url || '/dashboard/notifications',
      notificationId: d.notificationId || '',
      ...d,
    },
  };
}

function showPushNotification(payload) {
  const { title, body, icon, image, data } = payload;
  const tag = data?.notificationId ? `n-${data.notificationId}` : `tb-${Date.now()}`;
  const opts = {
    body,
    icon: icon || cachedLogoUrl || `${self.location.origin}/icon`,
    badge: icon || cachedLogoUrl || `${self.location.origin}/icon`,
    image: image || undefined,
    data,
    tag,
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200, 100, 200],
    requireInteraction: false,
  };
  return self.registration.showNotification(title, opts);
}

async function handleIncomingPush(fcmPayload) {
  await loadBranding();
  const payload = payloadFromFcm(fcmPayload);
  return showPushNotification(payload);
}

async function initFcm() {
  if (fcmReady) return;
  try {
    await loadBranding();
    const res = await fetch('/api/settings');
    const data = await res.json();
    const s = data?.settings || {};
    if (s.firebase_enabled !== '1' || !s.firebase_api_key || !s.firebase_project_id) return;

    if (!firebase.apps.length) {
      firebase.initializeApp({
        apiKey: s.firebase_api_key,
        authDomain: s.firebase_auth_domain || undefined,
        projectId: s.firebase_project_id,
        messagingSenderId: s.firebase_messaging_sender_id || undefined,
        appId: s.firebase_app_id || undefined,
      });
    }

    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => handleIncomingPush(payload));

    fcmReady = true;
  } catch (e) {
    console.error('[sw] FCM init failed', e);
  }
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  event.waitUntil(
    (async () => {
      try {
        const json = event.data.json();
        await handleIncomingPush(json);
      } catch (e) {
        console.error('[sw] push event failed', e);
        await loadBranding();
        await showPushNotification({
          title: 'Notification',
          body: '',
          icon: cachedLogoUrl,
          data: { url: '/dashboard/notifications' },
        });
      }
    })()
  );
});

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all([loadBranding(), initFcm()]));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([self.clients.claim(), loadBranding(), initFcm()]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/dashboard/notifications';
  const target = new URL(url, self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          if (client.navigate) client.navigate(target);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(target);
    })
  );
});
