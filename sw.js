/* 안약 타이머 - 오프라인 캐시 + 백그라운드 알람 보험 */
const CACHE = "eyedrop-v3";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then(hit => {
      if (hit) {
        fetch(e.request).then(res => {
          if (res && res.ok) caches.open(CACHE).then(c => c.put(e.request, res.clone()));
        }).catch(() => {});
        return hit;
      }
      return fetch(e.request).then(res => {
        if (res && res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});

/* ---- 백그라운드 알람 ----
   앱 화면이 잠들어도 서비스워커가 대신 알림을 띄워보려는 두 번째 보험.
   워커 자체가 잠들면 못 울릴 수 있어서, 화면 켜두기가 여전히 가장 확실하다. */
let alarmTimer = null;
let alarmAt = 0;
let alarmMin = 5;

self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.type === "schedule") {
    alarmAt = d.at || 0;
    alarmMin = d.min || 5;
    clearTimeout(alarmTimer);
    const wait = alarmAt - Date.now();
    if (wait > 0) alarmTimer = setTimeout(ring, wait);
  } else if (d.type === "cancel") {
    alarmAt = 0;
    clearTimeout(alarmTimer);
  }
});

async function ring() {
  if (!alarmAt) return;
  const at = alarmAt;
  alarmAt = 0;

  // 앱 화면이 살아 있으면 앱이 직접 알람을 울리므로 워커는 빠진다
  const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of clientList) {
    if (c.visibilityState === "visible") return;
  }

  await self.registration.showNotification("안약 시간", {
    body: alarmMin + "분 지났습니다. 다음 안약을 넣으세요.",
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: "eyedrop",
    renotify: true,
    requireInteraction: true,
    vibrate: [500, 200, 500, 200, 500],
    timestamp: at
  });
}

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.indexOf(self.registration.scope) === 0 && "focus" in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./index.html");
    })
  );
});
