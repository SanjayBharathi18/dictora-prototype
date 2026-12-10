import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Db } from "../db/connection.ts";

/**
 * Sign-in codes (CH-09.R2). A code is 6 digits, lasts 5 minutes and allows 5 tries. Only
 * `sha256(phone + code + secret)` is stored, with a random secret made at boot: a copy of the
 * database reveals no code, and a restart ends every open code. A code is used once.
 */
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_TRIES = 5;

export type OtpCheck =
  { ok: true } | { ok: false; reason: "invalid"; attemptsLeft: number } | { ok: false; reason: "expired" };

type OtpRow = { code_hash: string; expires_at: string; attempts: number };

export function createOtp(db: Db, now: () => number = Date.now, secret: Buffer = randomBytes(32)) {
  const hash = (phone: string, code: string) =>
    createHash("sha256").update(phone).update(code).update(secret).digest();
  const iso = (t: number) => new Date(t).toISOString();
  return {
    /** A new code for the phone, replacing any open one. The caller decides who may see it. */
    issue(phone: string): { code: string; expiresInSec: number } {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const t = now();
      db.prepare("DELETE FROM otp WHERE expires_at <= ?").run(iso(t));
      db.prepare(
        `INSERT INTO otp (phone, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)
         ON CONFLICT (phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
           attempts = 0, created_at = excluded.created_at`,
      ).run(phone, hash(phone, code).toString("hex"), iso(t + OTP_TTL_MS), iso(t));
      return { code, expiresInSec: OTP_TTL_MS / 1000 };
    },
    /** Checks a code. Right: it is used up. Wrong: one try fewer; none left, and the code is gone. */
    check(phone: string, code: string): OtpCheck {
      const r = db.prepare("SELECT code_hash, expires_at, attempts FROM otp WHERE phone = ?").get(phone) as
        OtpRow | undefined;
      if (!r) return { ok: false, reason: "expired" };
      if (r.expires_at <= iso(now()) || r.attempts >= OTP_MAX_TRIES) {
        db.prepare("DELETE FROM otp WHERE phone = ?").run(phone);
        return { ok: false, reason: "expired" };
      }
      const want = Buffer.from(r.code_hash, "hex");
      const got = hash(phone, code.trim());
      if (want.length === got.length && timingSafeEqual(want, got)) {
        db.prepare("DELETE FROM otp WHERE phone = ?").run(phone);
        return { ok: true };
      }
      const attempts = r.attempts + 1;
      if (attempts >= OTP_MAX_TRIES) db.prepare("DELETE FROM otp WHERE phone = ?").run(phone);
      else db.prepare("UPDATE otp SET attempts = ? WHERE phone = ?").run(attempts, phone);
      return { ok: false, reason: "invalid", attemptsLeft: OTP_MAX_TRIES - attempts };
    },
  };
}

export type Otp = ReturnType<typeof createOtp>;
