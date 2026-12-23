/* PA+ service worker: deja la app instalable, funciona con mala señal y sirve las fotos /_blob/<id>. */
// config.js escribe en window.PA_CONFIG: en el service worker no hay window (sin esto el SW no se instalaba y los avisos no funcionaban).
self.window = self;
importScripts('/lib/firebase-app-compat.js', '/lib/firebase-messaging-compat.js', '/config.js');

const VERSION = 'pa-v10';
const BASE = ['/', '/index.html', '/config.js', '/pa-runtime.js', '/agentes.js', '/manifest.webmanifest', '/logo-blanco.png', '/logo-negro.jpg', '/logo-pa.png',
  '/icons/icon-192-v4.png', '/icons/icon-512-v4.png', '/lib/firebase-app-compat.js', '/lib/firebase-auth-compat.js',
  '/lib/firebase-firestore-compat.js', '/lib/firebase-storage-compat.js', '/lib/firebase-messaging-compat.js', '/lib/jsQR.js', '/lib/qrcode.js'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== 'pa-fotos').map(k => caches.delete(k)))).then(() => self.clients.claim())); });

let mapa = {};
const esperando = [];
self.addEventListener('message', e => { if (e.data && e.data.tipo === 'blobs') { mapa = e.data.mapa || {}; esperando.splice(0).forEach(f => f()); } });
async function urlDe(id){
  if (mapa[id]) return mapa[id];
  (await self.clients.matchAll()).forEach(c => c.postMessage({ tipo: 'pideBlobs' }));
  await new Promise(r => { esperando.push(r); setTimeout(r, 4000); });
  return mapa[id];
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin && u.pathname.startsWith('/_blob/')) {
    const id = decodeURIComponent(u.pathname.slice(7));
    e.respondWith((async () => {
      const cache = await caches.open('pa-fotos'), hit = await cache.match('/_blob/' + id); if (hit) return hit;
      const url = await urlDe(id); if (!url) return new Response('', { status: 404 });
      const r = await fetch(url); if (r.ok) cache.put('/_blob/' + id, r.clone()); return r;
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Red primero (así siempre se ve la última versión); si no hay señal, lo guardado.
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});

// Notificaciones (aviso de las 9 AM y otros).
try {
  if (self.PA_CONFIG && self.PA_CONFIG.firebase.projectId !== 'PENDIENTE') {
    firebase.initializeApp(self.PA_CONFIG.firebase);
    firebase.messaging().onBackgroundMessage(p => {
      const n = p.notification || p.data || {};
      if (p.notification) return; // el aviso con «notification» ya lo muestra el teléfono; mostrarlo aquí lo duplicaba
      self.registration.showNotification(n.title || 'PA+', { body: n.body || '', icon: '/icons/icon-192-v4.png', badge: '/icons/icon-192-v4.png', data: { url: (p.data && p.data.url) || '/' } });
    });
  }
} catch (_) {}
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow((e.notification.data && e.notification.data.url) || '/'))); });
