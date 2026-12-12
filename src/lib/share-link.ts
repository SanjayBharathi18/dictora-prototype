import type { AppConfig } from "../../shared/schemas/api.ts";

/**
 * The patient's take-home link: one source for the Send-tab QR (after confirm and after a reload)
 * and the printout. The hosted address when there is one (PUBLIC_URL or Railway's domain), else the
 * address this page was opened with, which also works from a phone on the same network (BUG-042).
 */
export function shareLink(cfg: Pick<AppConfig, "publicUrl">, code: string, origin = location.origin): string {
  return `${(cfg.publicUrl ?? origin).replace(/\/+$/, "")}/patient/?code=${encodeURIComponent(code)}`;
}

/** True when a phone can't open the link: it points at this computer. */
export function linkIsLocal(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127\./.test(host);
}
