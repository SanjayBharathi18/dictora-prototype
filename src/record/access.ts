import { api, ApiErr } from "../lib/api.ts";
import { ACCESS_ID_RE, SHARE_TOKEN_RE } from "../../shared/schemas/record.ts";

const ACCESS_KEY = "dictora.record.access";
const TOKEN_KEY = "dictora.record.token";

/** Why the doctor's access ended, in words, for the 403 codes of the share check (R1.5, R1.8). */
export const ENDED: Record<string, { title: string; text: string }> = {
  share_pending: {
    title: "Waiting for her approval",
    text: "She hasn't answered yet. Her app is asking her.",
  },
  share_declined: {
    title: "She said no",
    text: "She chose not to share her record. Nothing of hers was shown.",
  },
  share_revoked: {
    title: "Access ended",
    text: "She stopped sharing her record. Ask her to share again if you need it.",
  },
  share_expired: {
    title: "Access ended",
    text: "This access has timed out. Ask her to show a new code.",
  },
  share_other_doctor: {
    title: "This record is open in another sign-in",
    text: "It was claimed by a different doctor. Sign in as that doctor, or ask her to show a new code.",
  },
  share_not_found: {
    title: "Access ended",
    text: "This access is no longer valid. Ask her to show a new code.",
  },
};

/**
 * The doctor's access to one shared record (CH-10): the `accessId` from the claim, kept in this tab's
 * sessionStorage only and checked against its shape, and the API under `/record-access/<id>`. Any 403 from
 * the share check (or a 404 for an unknown access) calls `onEnded`, which replaces the page (R1.5).
 */
export function createAccess(onEnded: (code: string) => void) {
  const stored = sessionStorage.getItem(ACCESS_KEY);
  let id: string | null = stored && ACCESS_ID_RE.test(stored) ? stored : null;

  const access = {
    get id(): string | null {
      return id;
    },
    set(next: string): void {
      if (!ACCESS_ID_RE.test(next)) throw new Error("bad access id");
      id = next;
      sessionStorage.setItem(ACCESS_KEY, next);
    },
    clear(): void {
      id = null;
      sessionStorage.removeItem(ACCESS_KEY);
    },
    /** `/api/record-access/<id><rest>`, for links (the file of an item). */
    href(rest = ""): string {
      return `/api/record-access/${encodeURIComponent(id ?? "")}${rest}`;
    },
    async call<T>(method: "GET" | "POST", rest: string, body?: unknown): Promise<T> {
      if (!id) throw new ApiErr(404, "share_not_found", "No access.", "", {});
      try {
        return await api<T>(method, `/record-access/${encodeURIComponent(id)}${rest}`, body);
      } catch (err) {
        if (
          err instanceof ApiErr &&
          ((err.status === 403 && err.code.startsWith("share_")) || err.code === "share_not_found")
        )
          onEnded(err.code);
        throw err;
      }
    },
  };
  return access;
}

export type Access = ReturnType<typeof createAccess>;

/** The QR token from `?t=`, kept until it is claimed (a guest types a name first) and taken off the URL. */
export function takeToken(fromUrl: string | null): string | null {
  if (fromUrl && SHARE_TOKEN_RE.test(fromUrl)) {
    sessionStorage.setItem(TOKEN_KEY, fromUrl);
    history.replaceState(null, "", location.pathname);
  }
  const t = sessionStorage.getItem(TOKEN_KEY);
  return t && SHARE_TOKEN_RE.test(t) ? t : null;
}

export function forgetToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}
