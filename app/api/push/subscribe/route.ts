import { NextResponse } from "next/server";
import { sendPushNotification, type PushSubscriptionPayload } from "@/lib/server/push";
import { savePushSubscription } from "@/lib/server/pushStore";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: PushSubscriptionPayload;
  try {
    body = (await request.json()) as PushSubscriptionPayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!body?.endpoint || typeof body.endpoint !== "string" || !body.keys?.p256dh || !body.keys?.auth) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  try {
    const subscriber = await savePushSubscription(body);
    try {
      await sendPushNotification(subscriber, {
        type: "TEST_NOTIFICATION",
        title: "این کارته",
        body: "Web Push با موفقیت به دستگاه شما رسید.",
        tag: "inkarete-web-push-test",
      });
      return NextResponse.json({ ok: true, testPushSent: true });
    } catch (error) {
      console.error("Push subscription saved, but test notification failed:", error);
      return NextResponse.json({
        ok: true,
        subscriptionSaved: true,
        testPushSent: false,
        warning: "Subscription saved, but the test notification could not be delivered",
      });
    }
  } catch (error) {
    console.error("Push subscription save failed:", error);
    return NextResponse.json({ error: "Failed to save push subscription" }, { status: 500 });
  }
}
