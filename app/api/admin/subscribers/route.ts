import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/server/adminAuth";
import { getPushSubscribers } from "@/lib/server/pushStore";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.ADMIN_API_SECRET) {
    return NextResponse.json({ error: "Admin access is not configured" }, { status: 503 });
  }
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const subscribers = await getPushSubscribers();
    return NextResponse.json({
      subscriberCount: subscribers.length,
      subscribers: subscribers.map((subscriber) => ({
        endpoint: subscriber.endpoint,
        notificationEnabled: subscriber.notificationEnabled,
        subscriptionStatus: subscriber.subscriptionStatus,
        createdAt: subscriber.createdAt,
        lastSeenAt: subscriber.lastSeenAt,
        lastPushAt: subscriber.lastPushAt ?? null,
        lastPushSuccessAt: subscriber.lastPushSuccessAt ?? null,
        lastPushFailureAt: subscriber.lastPushFailureAt ?? null,
      })),
    });
  } catch (error) {
    console.error("Failed to load push subscribers:", error);
    return NextResponse.json({ error: "Failed to load subscribers" }, { status: 500 });
  }
}
