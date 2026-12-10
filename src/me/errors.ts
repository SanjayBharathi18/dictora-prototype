import { ApiErr } from "../lib/api.ts";
import type { Vars } from "../../shared/i18n/t.ts";

/**
 * A failure in her language. The server's own messages are English, so the app shows its own `t()`
 * text for every code it knows, and a general one for the rest.
 */
export function errorText(err: unknown, t: (key: string, vars?: Vars) => string): string {
  if (!(err instanceof ApiErr)) return t("me.error");
  switch (err.code) {
    case "otp_invalid": {
      const left = Number(err.data["attemptsLeft"] ?? 0);
      return left > 0 ? t("me.signin.wrongCode", { left }) : t("me.signin.expired");
    }
    case "otp_expired":
      return t("me.signin.expired");
    case "rate_limited":
      return t("me.signin.tooMany");
    case "sms_unavailable":
      return t("me.signin.noSms");
    case "forbidden":
      return t("me.forbidden");
    case "offline":
    case "timeout":
    case "bad_response":
      return t("me.offline");
    default:
      return t("me.error");
  }
}

/** A cancel on purpose (a closed question, a newer request): say nothing. */
export function isCancel(err: unknown): boolean {
  return (
    (err instanceof ApiErr && err.code === "aborted") ||
    (err instanceof DOMException && err.name === "AbortError")
  );
}
