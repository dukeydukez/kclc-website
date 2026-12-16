// KCLC Staff portal service worker. Plain JavaScript: no imports, no caching,
// no fetch handler. It only shows alerts and routes taps back into /portal.
// Lock-screen text comes from the server's fixed wording table; this file adds
// only the fallback below, and never logs what it receives.
const FALLBACK = { title: "KCLC Staff", body: "Open the app to see what\u2019s new.", url: "/portal" };
const ICON = "/staff-app/icon-192.png";
const BADGE = "/staff-app/badge-96.png";
const BADGE_MAX = 99;

function safeUrl(value) {
  try {
    const parsed = new URL(value, self.location.origin);
    const inPortal = parsed.pathname === "/portal" || parsed.pathname.startsWith("/portal/");
    return parsed.origin === self.location.origin && inPortal ? parsed.pathname + parsed.search + parsed.hash : "/portal";
  } catch {
    return "/portal";
  }
}

function readPayload(event) {
  try {
    const parsed = event.data ? JSON.parse(event.data.text()) : null;
    if (parsed && typeof parsed === "object" && typeof parsed.title === "string" && parsed.title !== "") return parsed;
  } catch {
    // Fall through to the fallback.
  }
  return null;
}

function text(value, fallback) {
  return typeof value === "string" && value !== "" ? value : fallback;
}

async function applyBadge(count) {
  if (typeof count !== "number" || !isFinite(count)) return;
  const nav = self.navigator;
  if (!nav) return;
  const whole = Math.floor(count);
  try {
    if (whole <= 0) {
      if (typeof nav.clearAppBadge === "function") await nav.clearAppBadge();
    } else if (typeof nav.setAppBadge === "function") {
      await nav.setAppBadge(Math.min(whole, BADGE_MAX));
    }
  } catch {
    // A badge is a nicety; the notification matters more.
  }
}

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  const payload = readPayload(event);
  const title = payload ? payload.title : FALLBACK.title;
  const body = payload ? text(payload.body, FALLBACK.body) : FALLBACK.body;
  const url = payload ? safeUrl(payload.url) : FALLBACK.url;
  const tag = payload ? text(payload.tag, "portal") : "portal";
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, { body: body, icon: ICON, badge: BADGE, tag: tag, data: { url: url } }),
      applyBadge(payload ? payload.badge : null),
    ]),
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  const data = event.notification.data;
  const url = safeUrl(data && data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (windows) {
      const prefix = self.location.origin + "/portal";
      const open = windows.find(function (c) {
        return c.url === prefix || c.url.indexOf(prefix + "/") === 0 || c.url.indexOf(prefix + "?") === 0;
      });
      if (!open) return self.clients.openWindow(url);
      // A refused focus must not strand the tap: navigate anyway, and open a window if that fails too.
      return open
        .focus()
        .catch(function () {
          return undefined;
        })
        .then(function () {
          return open.navigate(url);
        })
        .catch(function () {
          return self.clients.openWindow(url);
        });
    }),
  );
});
