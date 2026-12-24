import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
} from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, NetworkOnly } from 'workbox-strategies';

interface SwWindowClient {
  url: string;
  focused?: boolean;
  visibilityState?: string;
  focus: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
  postMessage: (message: unknown) => void;
}

interface SwPushEvent extends Event {
  data?: {
    json: () => unknown;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationEvent extends Event {
  notification: {
    data?: { url?: string };
    close: () => void;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  location: Location;
  skipWaiting: () => Promise<void>;
  clients: {
    matchAll: (opts: {
      type: 'window';
      includeUncontrolled: boolean;
    }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  registration: ServiceWorkerRegistration;
  addEventListener: (
    type: string,
    listener: (ev: Event) => void
  ) => void;
}

const swSelf = self as unknown as SwGlobalScope;

void swSelf.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST);

registerRoute(
  ({ url }) =>
    url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/api/channels/media/'),
  new NetworkOnly()
);

registerRoute(
  ({ url, request }) =>
    url.origin === swSelf.location.origin &&
    request.destination !== 'document' &&
    /\.(?:png|jpe?g|svg|ico|webp|woff2?)$/i.test(url.pathname),
  new CacheFirst({
    cacheName: 'ondes-static-assets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 120,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

const navigationStrategy = new NetworkFirst({
  cacheName: 'ondes-pages-fallback',
  networkTimeoutSeconds: 3,
  plugins: [
    new CacheableResponsePlugin({
      statuses: [0, 200],
    }),
  ],
});

registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/ws') &&
    !url.pathname.startsWith('/.well-known/'),
  async (context) => {
    try {
      const response = await navigationStrategy.handle(context);
      if (response) return response;
    } catch {
      // fallback to precached shell when offline
    }
    const precached = await matchPrecache('/index.html');
    if (precached) return precached;
    return Response.error();
  }
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

interface OndesPushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  type?:
    | 'message'
    | 'invite'
    | 'friend_accept'
    | 'call'
    | 'group_call'
    | 'certification'
    | 'test'
    | 'urgent'
    | 'live';
}

function sanitizeLocalUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '/';
  try {
    const resolved = new URL(raw, swSelf.location.origin);
    if (resolved.origin !== swSelf.location.origin) return '/';
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return '/';
  }
}

swSelf.addEventListener('push', (rawEv) => {
  const ev = rawEv as SwPushEvent;
  let payload: OndesPushPayload = {
    title: 'Ondes',
    body: 'Nouvelle notification reçue.',
    tag: 'ondes-push',
    url: '/',
    type: 'message',
  };

  if (ev.data) {
    try {
      const parsed = ev.data.json() as OndesPushPayload;
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch {
      const txt = ev.data.text();
      if (txt) payload.body = txt;
    }
  }

  const targetUrl = sanitizeLocalUrl(payload.url);

  ev.waitUntil(
    (async () => {
      const windowClients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const hasFocusedForeground = windowClients.some(
        (c) => Boolean(c.focused) && c.visibilityState === 'visible'
      );

      if (payload.type === 'message' && hasFocusedForeground) {
        return;
      }

      const isUrgent = payload.type === 'urgent';
      const isInvite = payload.type === 'invite';
      const isHighPriority =
        isUrgent ||
        isInvite ||
        payload.type === 'live' ||
        payload.type === 'call' ||
        payload.type === 'group_call';
      await swSelf.registration.showNotification(payload.title || 'Ondes', {
        body: payload.body || 'Nouveau message sur Ondes.',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: payload.tag || (isUrgent ? 'ondes-urgent' : 'ondes-push'),
        renotify: isHighPriority,
        requireInteraction: isHighPriority,
        vibrate: isUrgent
          ? [350, 120, 350, 120, 500]
          : isHighPriority
          ? [250, 100, 250]
          : undefined,
        data: { url: targetUrl },
      } as NotificationOptions & { vibrate?: number[] });
    })()
  );
});

swSelf.addEventListener('notificationclick', (rawEv) => {
  const ev = rawEv as SwNotificationEvent;
  ev.notification.close();
  const targetPath = sanitizeLocalUrl(ev.notification.data?.url);
  const fullTargetUrl = new URL(targetPath, swSelf.location.origin).toString();
  const parsedTargetUrl = new URL(fullTargetUrl);
  const chatParam = parsedTargetUrl.searchParams.get('chat');
  const tabParam = parsedTargetUrl.searchParams.get('tab');
  const canalParam = parsedTargetUrl.searchParams.get('canal');

  ev.waitUntil(
    (async () => {
      const windowClients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      if (windowClients.length > 0) {
        const client = windowClients[0];
        await client.focus();
        if (chatParam) {
          client.postMessage({ type: 'ondes:open-chat', chatCode: chatParam });
        } else if (canalParam) {
          client.postMessage({ type: 'ondes:open-canal', canal: canalParam });
        } else if (tabParam) {
          client.postMessage({ type: 'ondes:open-tab', tab: tabParam });
        }
        return;
      }
      await swSelf.clients.openWindow(fullTargetUrl);
    })()
  );
});
