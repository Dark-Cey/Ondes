import {
  deletePushSubscriptionFromCloud,
  syncPushSubscriptionToCloud,
} from './firebaseAccount';

export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAppNotifications(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function playNotifySound(kind: 'message' | 'receipt' | 'call'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'receipt') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'call') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.46);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.07);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {
        // ignore close error
      });
    }, 600);
  } catch {
    // ignore audio autoplay restriction
  }
}

export async function showSystemNotification(
  title: string,
  body: string,
  tag?: string,
  opts?: { requireInteraction?: boolean }
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const requireInteraction = Boolean(opts?.requireInteraction);
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: tag || 'ondes-alert',
          requireInteraction,
          renotify: requireInteraction,
        } as NotificationOptions);
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: tag || 'ondes-alert',
      requireInteraction,
    });
  } catch {
    // ignore notification errors inside restricted frames
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function subscribeToWebPush(
  code: string,
  syncKey: string,
  authToken?: string | null
): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }

  try {
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (!keyRes.ok) return false;
    const keyData = (await keyRes.json()) as {
      enabled?: boolean;
      publicKey?: string | null;
    };
    if (!keyData.enabled || !keyData.publicKey) return false;

    const reg = await navigator.serviceWorker.ready;
    let subscription = await reg.pushManager.getSubscription();

    if (subscription?.options?.applicationServerKey) {
      const existingKey = arrayBufferToBase64Url(
        subscription.options.applicationServerKey
      );
      if (existingKey && existingKey !== keyData.publicKey) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }
    }

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const jsonSub = subscription.toJSON();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (syncKey) headers['x-ondes-sync-key'] = syncKey;
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code,
        subscription: jsonSub,
      }),
    });
    void syncPushSubscriptionToCloud(code, jsonSub).catch(() => {
      // non-fatal cloud mirror
    });
    return saveRes.ok;
  } catch {
    return false;
  }
}

export async function unsubscribeFromWebPush(
  code: string,
  syncKey: string,
  authToken?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (syncKey) headers['x-ondes-sync-key'] = syncKey;
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    await Promise.all([
      fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code, endpoint }),
      }).catch(() => {}),
      deletePushSubscriptionFromCloud().catch(() => {}),
    ]);
  } catch {
    // ignore push unsubscribe errors
  }
}

export async function hasActiveWebPushSubscription(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

export async function sendTestWebPush(
  code: string,
  syncKey: string,
  authToken?: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (syncKey) headers['x-ondes-sync-key'] = syncKey;
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const resp = await fetch('/api/push/test', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error ?? 'Échec du test Push.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Impossible de joindre le serveur Push.' };
  }
}

