# Inkarete — Architecture & Current Status

> این فایل وضعیت معماری پروژه و تصمیم‌های مهم refactor را ثبت می‌کند تا reviewهای بعدی از همین نقطه ادامه پیدا کنند.

## وضعیت فعلی

- برنامه با Next.js App Router روی Vercel اجرا می‌شود.
- Taskها و تنظیمات کاربر در IndexedDB محلی نگهداری می‌شوند.
- Web Push فقط برای بیدار کردن Service Worker استفاده می‌شود؛ برنامه زمان‌بندی taskها را از سرور دریافت نمی‌کند.
- `priority` و timezone قابل تنظیم از مدل و UI حذف شده‌اند.
- `showCategories` نمایش CategorySelect را کنترل می‌کند.

## معماری Notification

```text
GitHub Actions (~5 min wake-up)
        |
        v
Vercel API / push wake-up
        |
        v
Supabase PostgreSQL -> Web Push subscribers
        |
        v
Web Push -> Service Worker on device
        |
        +--> IndexedDB: tasks
        +--> IndexedDB: notification settings
        +--> local device clock
        |
        v
check reminder window
        |
        v
showNotification()
```

Web Push فقط یک **wake-up signal** است. Service Worker روی دستگاه taskهای local را از IndexedDB می‌خواند و بر اساس ساعت local دستگاه تصمیم می‌گیرد که notification باید نمایش داده شود یا نه. این طراحی به timer داخل صفحه وابسته نیست؛ صفحه ممکن است روی موبایل بسته یا suspend شود.

## Subscriber management

Supabase PostgreSQL منبع persistence برای Web Push Subscriberها است. جدول `public.push_subscriptions` از طریق migration زیر ساخته می‌شود:

- `supabase/migrations/20261128_create_push_subscriptions.sql`

ویژگی‌های Subscriber:

- `notificationEnabled`: ترجیح کاربر در برنامه؛ خاموش کردن آن Subscriber را حذف نمی‌کند.
- `subscriptionStatus`: یکی از `active`, `unknown`, `invalid`.
- `createdAt`, `lastSeenAt`
- `lastPushAt`, `lastPushSuccessAt`, `lastPushFailureAt`

قطع اینترنت، خاموش بودن گوشی یا suspend بودن مرورگر به‌تنهایی به معنی inactive بودن Subscriber نیست. خطای `404` یا `410` از Web Push فقط وضعیت را `invalid` می‌کند؛ رکورد حذف نمی‌شود.

### شروع تمیز

در مهاجرت از Upstash، هیچ رکوردی از Redis منتقل نمی‌شود. پس از راه‌اندازی Supabase، هر دستگاه با باز کردن برنامه و فعال‌سازی اعلان، Subscription خود را دوباره ثبت می‌کند. اطلاعات VAPID و منطق Service Worker تغییر نمی‌کنند.

### امنیت دیتابیس و پنل

- RLS روی جدول فعال است و هیچ policy عمومی برای `anon` یا `authenticated` تعریف نشده است.
- دسترسی دیتابیس فقط از APIهای server-side با `SUPABASE_SECRET_KEY` انجام می‌شود.
- `SUPABASE_SECRET_KEY` هرگز نباید با پیشوند `NEXT_PUBLIC_` تعریف یا در کد client استفاده شود.
- APIهای پنل مدیریت با `ADMIN_API_SECRET` و header با نام `x-admin-secret` محافظت می‌شوند.
- کلید مدیریت در UI فقط در `sessionStorage` همان تب نگهداری می‌شود.

## Environment variables

Vercel Production و Preview:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` — کلید Secret جدید Supabase؛ کلید legacy با نام `service_role` نیز تا زمان مهاجرت کلیدها قابل استفاده است.
- `ADMIN_API_SECRET` — یک مقدار تصادفی و قوی برای محافظت از APIهای مدیریت.
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`
- `PUSH_WAKEUP_SECRET`

GitHub Actions:

- `APP_URL`
- `PUSH_WAKEUP_SECRET`

مقادیر واقعی secret نباید در repository قرار بگیرند. پس از اطمینان از deploy موفق، متغیرهای قدیمی Upstash یعنی `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN` و `REDIS_URL` دیگر لازم نیستند و می‌توان آن‌ها را از Vercel حذف کرد.

## Timezone

Timezone قابل تنظیم توسط کاربر وجود ندارد.

- task time یک local wall-clock time است؛ مثل `18:00`.
- زمان فعلی بر اساس ساعت local خود دستگاه خوانده می‌شود.
- نباید دوباره `settings.timeZone` یا تبدیل‌های timezone قابل تنظیم اضافه شود.

## Reminder window

GitHub Actions تقریباً هر ۵ دقیقه wake-up می‌کند. cron زمان دقیق را تضمین نمی‌کند؛ Service Worker باید پنجره زمانی reminder داشته باشد تا تأخیر باعث از دست رفتن reminder نشود. هر occurrence باید فقط یک بار notification بدهد.

کلید deduplication باید بر اساس occurrence باشد، مانند:

```text
taskId + localDate + taskTime
```

## Page / UI

`app/page.tsx` مسئول task CRUD، UI state، settings UI، local persistence و نمایش CategorySelect است؛ scheduler یا timer notification نباید به page منتقل شود.

Category behavior:

- `showCategories = true` → CategorySelect نمایش داده می‌شود.
- `showCategories = false` → dropdown نمایش داده نمی‌شود و task جدید بدون category ذخیره می‌شود.
- category موجود روی taskهای قبلی پاک نمی‌شود.

## IndexedDB

Taskها و settings در IndexedDB محلی نگهداری می‌شوند. Schema و migration باید با حذف priority و timezone هماهنگ بماند. `showCategories` با مقدار پیش‌فرض `true` برای کاربران موجود اضافه شده است.

## PWA install prompt

Install prompt فقط وقتی برنامه نصب نشده است و مطابق منطق فعلی پروژه نمایش داده می‌شود. بعد از `appinstalled` یا قبول نصب، وضعیت نصب persist می‌شود تا refresh یا navigation باعث نمایش دوباره banner نشود.

## Priority — حذف‌شده

نباید `Priority` type، `PrioritySelect`، فیلد priority در task model، priority index در IndexedDB یا priority logic در UI/scheduling برگردد.

## فایل‌ها / نواحی مهم

- `app/page.tsx` — task UI و CRUD
- `app/settings/page.tsx` — تنظیمات و notification
- `lib/db.ts` — schema و migration IndexedDB
- `lib/notifications.ts` — permission و Push helpers
- Service Worker / `worker/` — schedule و نمایش notification در background
- `app/api/push/*` — subscription و wake-up endpoints
- `lib/server/pushStore.ts` — persistence و lifecycle Subscriberها در Supabase
- `lib/server/adminAuth.ts` — محافظت APIهای پنل مدیریت
- `app/admin/subscribers/page.tsx` — پنل مدیریت Subscriberها
- `.github/workflows/push-wakeup.yml` — cron امن wake-up

## موارد تست پس از استقرار

- اجرای واقعی wake-up از GitHub Actions
- ثبت مجدد Subscription از Android و iOS
- دریافت Push در حالت PWA بسته/background
- reminder با فاصله کمتر از پنجره ۵ دقیقه‌ای
- جلوگیری از duplicate notification
- تغییر/حذف task بعد از ایجاد subscription
- رفتار با ساعت دستی دستگاه
- مدیریت Subscriberهای `invalid` بدون حذف از دیتابیس
- خاموش/روشن کردن Notification از Settings و skip شدن wake-up برای Subscriber خاموش
- رد درخواست‌های پنل مدیریت بدون `ADMIN_API_SECRET` معتبر

## قانون refactor

سادگی اولویت دارد. برای هر feature جدید، قبل از اضافه کردن abstraction بررسی شود که آیا همان رفتار را می‌توان با Service Worker + IndexedDB + Web Push موجود پیاده کرد یا نه.
