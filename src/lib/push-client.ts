"use client";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function postSubscriptionToServer(sub: PushSubscription, userId?: string): Promise<boolean> {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch("/api/notifications/subscribe", {
    method: "POST",
    headers,
    body: JSON.stringify({ subscription: sub.toJSON(), user_id: userId }),
  });
  return res.ok;
}

export async function subscribeToPushNotifications(
  userId?: string
): Promise<{ ok: boolean; reason?: string }> {
  if (!isPushSupported()) {
    return { ok: false, reason: "Push notifications are not supported in this browser." };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    return { ok: false, reason: "Notification permission was denied." };
  }

  const keyRes = await fetch("/api/notifications/subscribe");
  const keyData = (await keyRes.json().catch(() => ({}))) as {
    configured?: boolean;
    publicKey?: string | null;
  };
  if (!keyData.configured || !keyData.publicKey) {
    return { ok: false, reason: "Push server keys (VAPID) are not configured yet." };
  }

  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const saved = await postSubscriptionToServer(sub, userId);
  if (!saved) {
    return { ok: false, reason: "Could not save device subscription." };
  }
  return { ok: true };
}

export async function syncExistingPushSubscription(userId?: string): Promise<void> {
  if (!isPushSupported() || Notification.permission !== "granted") return;
  try {
    const sub = await getActivePushSubscription();
    if (sub) {
      await postSubscriptionToServer(sub, userId);
    }
  } catch {
    // non-fatal
  }
}

export async function unsubscribeFromPushNotifications(userId?: string): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const sub = await getActivePushSubscription();
    if (!sub) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    await fetch("/api/notifications/subscribe", {
      method: "DELETE",
      headers,
      body: JSON.stringify({ endpoint: sub.endpoint, user_id: userId }),
    }).catch(() => {});

    await sub.unsubscribe().catch(() => {});
  } catch {
    // non-fatal
  }
}
