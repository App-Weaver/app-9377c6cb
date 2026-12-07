// Service worker for opt-in reminders: shows push messages sent while the app is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 80) : "Purrductive";
  const body = typeof data.body === "string" ? data.body.slice(0, 220) : "";
  const tag = typeof data.tag === "string" ? data.tag.slice(0, 40) : "purr-reminder";
  event.waitUntil(self.registration.showNotification(title, { body, tag, data: { url: "/app" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("/app");
    }),
  );
});
