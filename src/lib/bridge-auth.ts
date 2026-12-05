import "server-only";
import { timingSafeEqual } from "node:crypto";

export function bridgeAuthorized(req: Request) {
  const expected = process.env.BRIDGE_TOKEN;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || expected.length < 32 || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
