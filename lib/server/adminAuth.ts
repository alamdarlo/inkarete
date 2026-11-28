import { timingSafeEqual } from "node:crypto";

export function isAdminAuthorized(request: Request): boolean {
  const expectedSecret = process.env.ADMIN_API_SECRET;
  const providedSecret = request.headers.get("x-admin-secret");
  if (!expectedSecret || !providedSecret) return false;

  const expected = Buffer.from(expectedSecret);
  const provided = Buffer.from(providedSecret);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
