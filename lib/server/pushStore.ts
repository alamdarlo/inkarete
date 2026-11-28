import type { PushSubscriptionPayload } from "@/lib/server/push";

type SubscriptionStatus = "active" | "unknown" | "invalid";

export type PushSubscriber = PushSubscriptionPayload & {
  notificationEnabled: boolean;
  subscriptionStatus: SubscriptionStatus;
  createdAt: number;
  lastSeenAt: number;
  lastPushAt?: number;
  lastPushSuccessAt?: number;
  lastPushFailureAt?: number;
};

type SupabasePushRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  expiration_time: string | null;
  notification_enabled: boolean;
  subscription_status: SubscriptionStatus;
  created_at: string;
  last_seen_at: string;
  last_push_at: string | null;
  last_push_success_at: string | null;
  last_push_failure_at: string | null;
};

const PAGE_SIZE = 1000;

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be configured");
  return { url, secretKey };
}

async function supabaseRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, secretKey } = getSupabaseConfig();
  const headers = new Headers(init.headers);
  headers.set("apikey", secretKey);
  headers.set("Authorization", `Bearer ${secretKey}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Supabase request failed (${response.status}): ${details}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function toTimestamp(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function toIsoString(value: number | undefined): string | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  return new Date(value).toISOString();
}

function fromDatabase(row: SupabasePushRow): PushSubscriber {
  const lastPushAt = toTimestamp(row.last_push_at);
  const lastPushSuccessAt = toTimestamp(row.last_push_success_at);
  const lastPushFailureAt = toTimestamp(row.last_push_failure_at);
  return {
    endpoint: row.endpoint,
    expirationTime: toTimestamp(row.expiration_time) ?? null,
    keys: { p256dh: row.p256dh, auth: row.auth },
    notificationEnabled: row.notification_enabled,
    subscriptionStatus: row.subscription_status,
    createdAt: toTimestamp(row.created_at) ?? Date.now(),
    lastSeenAt: toTimestamp(row.last_seen_at) ?? Date.now(),
    ...(lastPushAt ? { lastPushAt } : {}),
    ...(lastPushSuccessAt ? { lastPushSuccessAt } : {}),
    ...(lastPushFailureAt ? { lastPushFailureAt } : {}),
  };
}

function toDatabase(subscriber: PushSubscriber): SupabasePushRow {
  return {
    endpoint: subscriber.endpoint,
    p256dh: subscriber.keys.p256dh,
    auth: subscriber.keys.auth,
    expiration_time: toIsoString(subscriber.expirationTime ?? undefined),
    notification_enabled: subscriber.notificationEnabled,
    subscription_status: subscriber.subscriptionStatus,
    created_at: new Date(subscriber.createdAt).toISOString(),
    last_seen_at: new Date(subscriber.lastSeenAt).toISOString(),
    last_push_at: toIsoString(subscriber.lastPushAt),
    last_push_success_at: toIsoString(subscriber.lastPushSuccessAt),
    last_push_failure_at: toIsoString(subscriber.lastPushFailureAt),
  };
}

async function saveSubscriber(subscriber: PushSubscriber): Promise<void> {
  const query = new URLSearchParams({ on_conflict: "endpoint" });
  await supabaseRequest<SupabasePushRow[]>(`push_subscriptions?${query.toString()}`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(toDatabase(subscriber)),
  });
}

export async function savePushSubscription(subscription: PushSubscriptionPayload): Promise<PushSubscriber> {
  const current = await getPushSubscriber(subscription.endpoint);
  const now = Date.now();
  const subscriber: PushSubscriber = {
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime ?? null,
    keys: subscription.keys,
    notificationEnabled: current?.notificationEnabled ?? true,
    subscriptionStatus: "active",
    createdAt: current?.createdAt ?? now,
    lastSeenAt: now,
    ...(current?.lastPushAt ? { lastPushAt: current.lastPushAt } : {}),
    ...(current?.lastPushSuccessAt ? { lastPushSuccessAt: current.lastPushSuccessAt } : {}),
    ...(current?.lastPushFailureAt ? { lastPushFailureAt: current.lastPushFailureAt } : {}),
  };
  await saveSubscriber(subscriber);
  return subscriber;
}

export async function getPushSubscribers(): Promise<PushSubscriber[]> {
  const subscribers: PushSubscriber[] = [];
  let offset = 0;
  while (true) {
    const query = new URLSearchParams({ select: "*", order: "created_at.asc" });
    const page = await supabaseRequest<SupabasePushRow[]>(`push_subscriptions?${query.toString()}`, {
      headers: { "Range-Unit": "items", Range: `${offset}-${offset + PAGE_SIZE - 1}` },
    });
    subscribers.push(...page.map(fromDatabase));
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return subscribers;
}

export async function getPushSubscriberCount(): Promise<number> {
  return (await getPushSubscribers()).length;
}

export async function getPushSubscriber(endpoint: string): Promise<PushSubscriber | null> {
  const query = new URLSearchParams({ select: "*", endpoint: `eq.${endpoint}`, limit: "1" });
  const rows = await supabaseRequest<SupabasePushRow[]>(`push_subscriptions?${query.toString()}`);
  return rows[0] ? fromDatabase(rows[0]) : null;
}

export async function setPushNotificationEnabled(endpoint: string, enabled: boolean): Promise<boolean> {
  const subscriber = await getPushSubscriber(endpoint);
  if (!subscriber) return false;
  subscriber.notificationEnabled = enabled;
  subscriber.lastSeenAt = Date.now();
  await saveSubscriber(subscriber);
  return true;
}

export async function recordPushSuccess(subscriber: PushSubscriber): Promise<void> {
  const now = Date.now();
  subscriber.subscriptionStatus = "active";
  subscriber.lastPushAt = now;
  subscriber.lastPushSuccessAt = now;
  await saveSubscriber(subscriber);
}

export async function recordPushFailure(subscriber: PushSubscriber, invalid: boolean): Promise<void> {
  const now = Date.now();
  subscriber.subscriptionStatus = invalid ? "invalid" : "unknown";
  subscriber.lastPushAt = now;
  subscriber.lastPushFailureAt = now;
  await saveSubscriber(subscriber);
}
