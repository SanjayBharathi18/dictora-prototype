import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Db } from "../db/connection.ts";

/**
 * Sessions for patients (phone + OTP) and demo doctors (CH-09). The browser holds a random token in
 * an httpOnly, SameSite=Lax cookie (`Secure` when hosted); the database keeps only its SHA-256, so a
 * copy of the database can't sign anyone in.
 */
export type SessionKind = "patient" | "doctor";

export const SESSION_COOKIE: Record<SessionKind, string> = { patient: "dx_pat", doctor: "dx_doc" };

/** Patients stay signed in for 30 days; a demo doctor for 12 hours. */
export const SESSION_TTL_MS: Record<SessionKind, number> = {
  patient: 30 * 86_400_000,
  doctor: 12 * 3_600_000,
};

/** The cookies are sent only to the API. */
const COOKIE_PATH = "/api";

export type Session = {
  kind: SessionKind;
  accountId: string | null;
  doctorId: string | null;
  expiresAt: string;
};

type SessionRow = {
  kind: SessionKind;
  account_id: string | null;
  doctor_id: string | null;
  expires_at: string;
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function createSessions(db: Db, now: () => number = Date.now) {
  return {
    /** Starts a session and returns its token, for the cookie. Expired sessions are swept first. */
    start(kind: SessionKind, who: { accountId?: string; doctorId?: string }): string {
      const token = randomBytes(32).toString("base64url");
      const t = now();
      db.prepare("DELETE FROM session WHERE expires_at <= ?").run(new Date(t).toISOString());
      db.prepare(
        "INSERT INTO session (id, kind, account_id, doctor_id, created_at, expires_at) VALUES (?,?,?,?,?,?)",
      ).run(
        hash(token),
        kind,
        who.accountId ?? null,
        who.doctorId ?? null,
        new Date(t).toISOString(),
        new Date(t + SESSION_TTL_MS[kind]).toISOString(),
      );
      return token;
    },
    /** The live session of that kind for a token, or null (none, another kind, or expired). */
    get(token: string | undefined, kind: SessionKind): Session | null {
      if (!token || token.length > 128) return null;
      const r = db
        .prepare("SELECT kind, account_id, doctor_id, expires_at FROM session WHERE id = ? AND kind = ?")
        .get(hash(token), kind) as SessionRow | undefined;
      if (!r || r.expires_at <= new Date(now()).toISOString()) return null;
      return { kind: r.kind, accountId: r.account_id, doctorId: r.doctor_id, expiresAt: r.expires_at };
    },
    end(token: string | undefined): void {
      if (token) db.prepare("DELETE FROM session WHERE id = ?").run(hash(token));
    },
  };
}

export type Sessions = ReturnType<typeof createSessions>;

export function sessionToken(c: Context, kind: SessionKind): string | undefined {
  return getCookie(c, SESSION_COOKIE[kind]);
}

export function setSessionCookie(c: Context, kind: SessionKind, token: string, secure: boolean): void {
  setCookie(c, SESSION_COOKIE[kind], token, {
    httpOnly: true,
    sameSite: "Lax",
    secure,
    path: COOKIE_PATH,
    maxAge: SESSION_TTL_MS[kind] / 1000,
  });
}

export function clearSessionCookie(c: Context, kind: SessionKind, secure: boolean): void {
  deleteCookie(c, SESSION_COOKIE[kind], { httpOnly: true, sameSite: "Lax", secure, path: COOKIE_PATH });
}
