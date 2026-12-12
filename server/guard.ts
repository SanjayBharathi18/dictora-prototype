import type { Context } from "hono";
import { isIP } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import { ApiError, createRateLimiter } from "./http.ts";

export type TrustProxy = "railway" | "on" | "off";

/**
 * The caller's address, for rate limits. Only a header our own proxy sets is trusted. The raw
 * X-Forwarded-For string is whatever the caller sends, so rotating it used to skip every limit (BUG-041).
 *   railway  X-Real-IP, which Railway's edge sets to the client address
 *   on       the right-most X-Forwarded-For hop: the one our proxy added (the left ones are the caller's)
 *   off      the socket address
 */
export function clientIp(c: Context, trust: TrustProxy): string {
  if (trust === "railway") {
    const ip = c.req.header("x-real-ip")?.trim();
    if (ip && isIP(ip)) return ip;
  } else if (trust === "on") {
    const hop = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (hop && isIP(hop)) return hop;
  }
  try {
    return getConnInfo(c).remote.address ?? "local";
  } catch {
    return "local"; // no socket: an in-process request (tests)
  }
}

/**
 * Per-client limits for every paid route: AI (/api/ai/*, share instructions) and speech
 * (/api/speech/*). Units are upstream calls, so a long text-to-speech request counts once per part
 * (BUG-082). One instance per app, shared by all routes.
 */
export function createLimits(cfg: { trustProxy: TrustProxy }) {
  const ai = createRateLimiter(40, 60_000);
  const speech = createRateLimiter(120, 60_000);
  const check =
    (allow: (key: string, units?: number) => boolean, what: string) =>
    (c: Context, units = 1): void => {
      if (!allow(clientIp(c, cfg.trustProxy), units))
        throw new ApiError(
          429,
          "rate_limited",
          `Too many ${what} requests.`,
          "Wait a few seconds and try again.",
        );
    };
  return { ai: check(ai, "AI"), speech: check(speech, "speech") };
}

export type Limits = ReturnType<typeof createLimits>;
