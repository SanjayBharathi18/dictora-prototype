import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ApiError } from "./http.ts";

/**
 * Request-level guards for /api (BUG-084, BUG-086). Per-route guards (client IP, rate limits,
 * budgets) live with their routes.
 */
const KB = 1024;
const AUDIO_PATH = "/api/speech/transcribe";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Largest body each route accepts. 20,000 Indic characters are about 60 KB of UTF-8. */
export function bodyLimitFor(method: string, path: string): number | null {
  if (!MUTATING.has(method)) return null;
  if (path === AUDIO_PATH) return 2_000_000; // the same as MAX_AUDIO_BYTES in routes/speech.ts
  if (method === "PUT" && /^\/api\/visits\/[^/]+\/note$/.test(path)) return 512 * KB;
  if (path.startsWith("/api/ai/") || /^\/api\/visits\/[^/]+\/segments$/.test(path)) return 256 * KB;
  // CH-11: a 6 MB photo or PDF as base64 in JSON (MAX_UPLOAD_BASE64 in shared/schemas/sources.ts).
  if (method === "POST" && /^\/api\/me\/patients\/[^/]+\/uploads$/.test(path)) return 8 * 1024 * KB;
  return 64 * KB;
}

const tooLarge = () =>
  new ApiError(413, "payload_too_large", "That request is too large.", "Send a shorter recording or text.");

export function bodyLimits(): MiddlewareHandler {
  const bySize = new Map<number, MiddlewareHandler>();
  return async (c, next) => {
    const max = bodyLimitFor(c.req.method, c.req.path);
    if (max === null) return next();
    let mw = bySize.get(max);
    if (!mw) {
      mw = bodyLimit({
        maxSize: max,
        onError: () => {
          throw tooLarge();
        },
      });
      bySize.set(max, mw);
    }
    return mw(c, next);
  };
}

const crossSite = () =>
  new ApiError(
    403,
    "cross_site",
    "Requests from other sites are not accepted.",
    "Open Dictora itself and try again.",
  );

/**
 * Only Dictora's own pages may change data: any web page could otherwise POST a form to a local
 * install, e.g. reset the demo (BUG-086). Checking where the request comes from and that it is JSON
 * (or audio) is enough. The session cookies (CH-09) are SameSite=Lax, so another site's page can't
 * send them with a write either.
 */
export function sameOriginWrites(opts: { hosted: boolean; publicHost: string | null }): MiddlewareHandler {
  return async (c, next) => {
    if (!MUTATING.has(c.req.method) || !c.req.path.startsWith("/api/")) return next();
    if (c.req.header("sec-fetch-site") === "cross-site") throw crossSite();
    const origin = c.req.header("origin");
    if (origin && origin !== "null") {
      let host: string;
      try {
        host = new URL(origin).host;
      } catch {
        throw crossSite();
      }
      // Behind a proxy the browser's host may arrive as X-Forwarded-Host; the public URL also counts.
      const own = [c.req.header("host"), c.req.header("x-forwarded-host"), opts.publicHost];
      const devProxy = !opts.hosted && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
      if (!own.includes(host) && !devProxy) throw crossSite();
    } else if (origin === "null") throw crossSite();
    const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    const ok =
      c.req.path === AUDIO_PATH
        ? type.startsWith("audio/") || type === "application/octet-stream"
        : type === "application/json";
    if (!ok)
      throw new ApiError(
        415,
        "unsupported_media_type",
        "Unsupported request type.",
        "Dictora's pages send JSON (or audio for speech).",
      );
    return next();
  };
}

/** Content Security Policy for every page (BUG-087). Inline styles stay allowed for \`style\` attributes. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
