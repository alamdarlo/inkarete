"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import RefreshIcon from "@mui/icons-material/Refresh";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";
import NotificationsOffIcon from "@mui/icons-material/NotificationsOff";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import HelpIcon from "@mui/icons-material/Help";
import ErrorIcon from "@mui/icons-material/Error";
import SendIcon from "@mui/icons-material/Send";

type Subscriber = {
  endpoint: string;
  notificationEnabled: boolean;
  subscriptionStatus: "active" | "unknown" | "invalid";
  createdAt: number;
  lastSeenAt: number;
  lastPushAt: number | null;
  lastPushSuccessAt: number | null;
  lastPushFailureAt: number | null;
};

type AdminResponse = { subscriberCount: number; subscribers: Subscriber[] };
type TestResult = { total: number; attempted: number; sent: number; skippedDisabled: number; invalid: number; failed: number };

function formatDate(value: number | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(value);
}

function endpointLabel(endpoint: string) {
  try {
    return new URL(endpoint).origin;
  } catch {
    return endpoint.slice(0, 48);
  }
}

export default function SubscribersAdminPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [adminSecret, setAdminSecret] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  useEffect(() => {
    const storedSecret = sessionStorage.getItem("inkarete-admin-secret");
    if (storedSecret) {
      setAdminSecret(storedSecret);
      setAuthorized(true);
    } else {
      setLoading(false);
    }
  }, []);

  const loadSubscribers = useCallback(async () => {
    if (!adminSecret) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/subscribers", {
        cache: "no-store",
        headers: { "x-admin-secret": adminSecret },
      });

      if (response.status === 401) {
        sessionStorage.removeItem("inkarete-admin-secret");
        setAuthorized(false);
        throw new Error("کلید مدیریت معتبر نیست.");
      }
      if (response.status === 503) {
        throw new Error("کلید ADMIN_API_SECRET در تنظیمات سرور ثبت نشده است.");
      }
      if (!response.ok) throw new Error("خطا در دریافت Subscriberها");

      const data = (await response.json()) as AdminResponse;
      setSubscribers(data.subscribers);
      setSubscriberCount(data.subscriberCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای نامشخص");
    } finally {
      setLoading(false);
    }
  }, [adminSecret]);

  useEffect(() => {
    if (authorized && adminSecret) void loadSubscribers();
  }, [authorized, adminSecret, loadSubscribers]);

  function saveAdminSecret() {
    const value = adminSecret.trim();
    if (!value) {
      setError("کلید مدیریت را وارد کنید.");
      return;
    }
    sessionStorage.setItem("inkarete-admin-secret", value);
    setAdminSecret(value);
    setAuthorized(true);
    setError("");
  }

  function clearAdminSecret() {
    sessionStorage.removeItem("inkarete-admin-secret");
    setAdminSecret("");
    setAuthorized(false);
    setSubscribers([]);
    setSubscriberCount(0);
    setTestResult(null);
  }

  async function sendTestPush() {
    setTesting(true);
    setError("");
    setTestResult(null);
    try {
      const response = await fetch("/api/admin/subscribers/test", {
        method: "POST",
        headers: { "x-admin-secret": adminSecret },
      });
      const data = (await response.json()) as TestResult & { error?: string };
      if (response.status === 401) {
        sessionStorage.removeItem("inkarete-admin-secret");
        setAuthorized(false);
      }
      if (!response.ok) throw new Error(data.error || "ارسال اعلان تستی ناموفق بود");
      setTestResult(data);
      await loadSubscribers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای نامشخص");
    } finally {
      setTesting(false);
    }
  }

  const stats = useMemo(() => ({
    total: subscribers.length,
    enabled: subscribers.filter((item) => item.notificationEnabled).length,
    disabled: subscribers.filter((item) => !item.notificationEnabled).length,
    active: subscribers.filter((item) => item.subscriptionStatus === "active").length,
    unknown: subscribers.filter((item) => item.subscriptionStatus === "unknown").length,
    invalid: subscribers.filter((item) => item.subscriptionStatus === "invalid").length,
  }), [subscribers]);

  return (
    <main dir="rtl" className="min-h-screen bg-slate-100 px-3 py-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:px-5">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold">مدیریت Subscriberها</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">وضعیت Web Push و چرخه عمر Subscriberها</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              value={adminSecret}
              onChange={(event) => setAdminSecret(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveAdminSecret();
              }}
              placeholder="کلید مدیریت"
              autoComplete="off"
              className="h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button type="button" onClick={saveAdminSecret} className="h-9 rounded-lg bg-slate-700 px-3 text-xs text-white transition hover:bg-slate-800">
              اتصال
            </button>
            {authorized && (
              <button type="button" onClick={clearAdminSecret} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                خروج
              </button>
            )}
            <button
              type="button"
              onClick={() => void sendTestPush()}
              disabled={!authorized || testing || loading || subscribers.length === 0}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SendIcon fontSize="small" />
              {testing ? "در حال ارسال..." : "ارسال تست به همه"}
            </button>
            <button
              type="button"
              onClick={() => void loadSubscribers()}
              disabled={!authorized || loading || testing}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <RefreshIcon fontSize="small" />
              بروزرسانی
            </button>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <Stat label="کل Subscriberها" value={subscriberCount} />
          <Stat label="نمایش داده‌شده" value={stats.total} />
          <Stat label="اعلان روشن" value={stats.enabled} />
          <Stat label="اعلان خاموش" value={stats.disabled} />
          <Stat label="Active" value={stats.active} />
          <Stat label="Unknown" value={stats.unknown} />
          <Stat label="Invalid" value={stats.invalid} />
        </div>

        {testResult && (
          <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            ارسال تست انجام شد: {testResult.sent} ارسال موفق، {testResult.failed} ناموفق، {testResult.skippedDisabled} خاموش و {testResult.invalid} نامعتبر.
          </div>
        )}
        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          {!authorized ? (
            <div className="p-8 text-center text-sm text-slate-400">
              برای مشاهده Subscriberها، ابتدا کلید مدیریت را وارد و روی «اتصال» کلیک کنید.
              <div className="mt-2 text-xs">کلید فقط در session همین تب نگهداری می‌شود.</div>
            </div>
          ) : loading ? (
            <div className="p-8 text-center text-sm text-slate-400">در حال دریافت اطلاعات...</div>
          ) : subscribers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">هنوز Subscriberای ثبت نشده است.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700">
              {subscribers.map((subscriber) => (
                <article key={subscriber.endpoint} className="p-3 sm:p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="max-w-full truncate text-sm font-medium" title={subscriber.endpoint}>{endpointLabel(subscriber.endpoint)}</span>
                        <StatusBadge status={subscriber.subscriptionStatus} />
                        {subscriber.notificationEnabled ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            <NotificationsActiveIcon sx={{ fontSize: 14 }} />اعلان روشن
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                            <NotificationsOffIcon sx={{ fontSize: 14 }} />اعلان خاموش
                          </span>
                        )}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-400 sm:grid-cols-4">
                        <span>ثبت: {formatDate(subscriber.createdAt)}</span>
                        <span>آخرین مشاهده: {formatDate(subscriber.lastSeenAt)}</span>
                        <span>آخرین Push: {formatDate(subscriber.lastPushAt)}</span>
                        <span>آخرین موفق: {formatDate(subscriber.lastPushSuccessAt)}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400 lg:text-left">آخرین خطا: {formatDate(subscriber.lastPushFailureAt)}</div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <p className="mt-3 text-[11px] text-slate-400">دسترسی این پنل با ADMIN_API_SECRET کنترل می‌شود. کلید فقط در session همین تب نگهداری می‌شود.</p>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800"><div className="text-[11px] text-slate-400">{label}</div><div className="mt-1 text-lg font-bold">{value}</div></div>;
}

function StatusBadge({ status }: { status: Subscriber["subscriptionStatus"] }) {
  const config = {
    active: { label: "Active", icon: CheckCircleIcon, className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" },
    unknown: { label: "Unknown", icon: HelpIcon, className: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" },
    invalid: { label: "Invalid", icon: ErrorIcon, className: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300" },
  }[status];
  const Icon = config.icon;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] ${config.className}`}><Icon sx={{ fontSize: 14 }} />{config.label}</span>;
}
