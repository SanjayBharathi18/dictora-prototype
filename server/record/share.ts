import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Context } from "hono";
import { ApiError, type Deps } from "../http.ts";
import { doctorSession } from "../auth/guard.ts";
import type { Role } from "../../shared/schemas/platform.ts";
import {
  ACCESS_ID_RE,
  ShareConsent,
  ShareViewWhat,
  type Share,
  type ShareClaimer,
  type ShareDecision,
  type ShareStatus,
  type ShareView,
} from "../../shared/schemas/record.ts";

/**
 * Sharing her record: the state machine `open → claimed → approved | declined`, revoked by her
 * or expired by time. Only hashes are stored: of the QR token, of the 6-digit code (with a secret that lives
 * only in this process), and of the doctor's access id. Expiry is applied lazily, on every read.
 */

/** The QR and code can be claimed for 15 minutes. */
const CLAIM_MS = 15 * 60_000;
/** A claim waits 30 minutes for her answer. */
export const ANSWER_MS = 30 * 60_000;
/** Her yes opens the record for 24 hours. */
const ACCESS_MS = 24 * 60 * 60_000;
/** A typed code is looked up among the last day's shares only: an older code means nothing now. */
const CODE_LOOKBACK_MS = 24 * 60 * 60_000;

/** A stolen database reveals no code: the secret is never stored, so a restart ends open codes (not QRs). */
const CODE_SECRET = randomBytes(32);

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");
const codeHash = (code: string): string =>
  createHash("sha256").update(CODE_SECRET).update(code).digest("hex");

export type ShareRow = {
  id: string;
  patient_id: string;
  status: ShareStatus;
  token_hash: string;
  code_hash: string;
  claim_until: string;
  created_by: string;
  claimer_kind: "doctor" | "guest" | null;
  claimer_doctor_id: string | null;
  claimer_hospital_id: string | null;
  claimer_name: string | null;
  claimer_hospital: string | null;
  access_hash: string | null;
  claimed_at: string | null;
  decided_at: string | null;
  consent_json: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

/** Who claims: the signed-in doctor (with their hospital), or a guest's typed name and hospital. */
export type Claimant =
  | {
      kind: "doctor";
      doctorId: string;
      hospitalId: string;
      name: string;
      hospital: string;
      specialty: string | null;
    }
  | { kind: "guest"; name: string; hospital: string };

export type ClaimOutcome =
  { ok: true; accessId: string; share: ShareRow } | { ok: false; reason: "not_found" | "expired" | "used" };

/** Six digits, from whatever she read out ("482 913", "482-913"); null when it can't be a code. */
export function normalizeCode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function createShares(d: Deps, clock: () => number = Date.now) {
  const db = d.db;
  const iso = (t: number) => new Date(t).toISOString();

  const lapsed = (r: ShareRow, now: number): boolean =>
    (r.status === "open" && Date.parse(r.claim_until) <= now) ||
    (r.status === "claimed" && r.claimed_at !== null && Date.parse(r.claimed_at) + ANSWER_MS <= now) ||
    (r.status === "approved" && r.expires_at !== null && Date.parse(r.expires_at) <= now);

  /** The row with its time-outs applied (and stored): a share past its window is `expired`. */
  const fresh = (r: ShareRow | undefined): ShareRow | null => {
    if (!r) return null;
    if (!lapsed(r, clock())) return r;
    db.prepare("UPDATE share SET status = 'expired' WHERE id = ? AND status = ?").run(r.id, r.status);
    return { ...r, status: "expired" };
  };

  const row = (id: string): ShareRow | null =>
    fresh(db.prepare("SELECT * FROM share WHERE id = ?").get(id) as ShareRow | undefined);

  const viewCount = db.prepare("SELECT COUNT(*) AS n FROM share_view WHERE share_id = ?");

  const claimerOf = (r: ShareRow): ShareClaimer | null =>
    r.claimer_kind === null
      ? null
      : {
          kind: r.claimer_kind,
          name: r.claimer_name ?? "",
          hospital: r.claimer_hospital,
          specialty:
            r.claimer_kind === "doctor" && r.claimer_doctor_id
              ? ((
                  db.prepare("SELECT specialty FROM doctor WHERE id = ?").get(r.claimer_doctor_id) as
                    { specialty: string | null } | undefined
                )?.specialty ?? null)
              : null,
          signedIn: r.claimer_kind === "doctor",
        };

  const consentOf = (json: string | null): ShareConsent | null => {
    if (!json) return null;
    try {
      const c = ShareConsent.safeParse(JSON.parse(json));
      return c.success ? c.data : null;
    } catch {
      return null;
    }
  };

  const out = (r: ShareRow): Share => ({
    id: r.id,
    patientId: r.patient_id,
    status: r.status,
    createdAt: r.created_at,
    claimUntil: r.claim_until,
    claimer: claimerOf(r),
    claimedAt: r.claimed_at,
    answerBy: r.claimed_at ? iso(Date.parse(r.claimed_at) + ANSWER_MS) : null,
    decidedAt: r.decided_at,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    consent: consentOf(r.consent_json),
    views: (viewCount.get(r.id) as { n: number }).n,
  });

  /** Her share, or null when the id isn't one of hers. */
  const hers = (patientId: string, shareId: string): ShareRow | null => {
    const r = row(shareId);
    return r && r.patient_id === patientId ? r : null;
  };

  const shares = {
    /**
     * A new share: a QR token and a 6-digit code, claimable for 15 minutes. Her earlier unclaimed
     * shares end, so only the code on her screen works. The token and code are returned once, never stored.
     */
    create(patientId: string, accountId: string): { share: Share; token: string; code: string } {
      const now = clock();
      const id = randomUUID();
      const token = randomBytes(16).toString("base64url");
      let code = "";
      db.transaction(() => {
        db.prepare("UPDATE share SET status = 'expired' WHERE patient_id = ? AND status = 'open'").run(
          patientId,
        );
        // Unique among the codes that can be claimed now.
        const clash = db.prepare(
          "SELECT 1 FROM share WHERE code_hash = ? AND status = 'open' AND claim_until > ?",
        );
        do code = String(randomInt(0, 1_000_000)).padStart(6, "0");
        while (clash.get(codeHash(code), iso(now)));
        db.prepare(
          `INSERT INTO share (id, patient_id, status, token_hash, code_hash, claim_until, created_by, created_at)
           VALUES (?, ?, 'open', ?, ?, ?, ?, ?)`,
        ).run(id, patientId, sha256(token), codeHash(code), iso(now + CLAIM_MS), accountId, iso(now));
      })();
      return { share: out(row(id)!), token, code };
    },

    /** Her latest 20 shares, newest first, with their time-outs applied. */
    list(patientId: string): Share[] {
      return (
        db
          .prepare("SELECT * FROM share WHERE patient_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20")
          .all(patientId) as ShareRow[]
      ).map((r) => out(fresh(r)!));
    },

    get(patientId: string, shareId: string): Share | null {
      const r = hers(patientId, shareId);
      return r ? out(r) : null;
    },

    /**
     * A doctor claims the share by its QR token or code. Only an open share in its window can be
     * claimed, once: the claimer is recorded and gets an access id, of which only the hash is kept.
     */
    claim(by: { token: string } | { code: string }, who: Claimant): ClaimOutcome {
      const now = clock();
      let r: ShareRow | null;
      if ("token" in by) {
        r = fresh(
          db.prepare("SELECT * FROM share WHERE token_hash = ?").get(sha256(by.token)) as
            ShareRow | undefined,
        );
      } else {
        const hash = codeHash(by.code);
        const live = db
          .prepare(
            "SELECT * FROM share WHERE code_hash = ? AND status = 'open' AND claim_until > ? ORDER BY created_at DESC LIMIT 1",
          )
          .get(hash, iso(now)) as ShareRow | undefined;
        r = fresh(
          live ??
            (db
              .prepare(
                "SELECT * FROM share WHERE code_hash = ? AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
              )
              .get(hash, iso(now - CODE_LOOKBACK_MS)) as ShareRow | undefined),
        );
      }
      if (!r) return { ok: false, reason: "not_found" };
      const accessId = randomBytes(24).toString("base64url");
      // The same signed-in doctor again (a new tab, a lost page): a fresh access id; the old one stops working.
      if (
        (r.status === "claimed" || r.status === "approved") &&
        who.kind === "doctor" &&
        r.claimer_kind === "doctor" &&
        r.claimer_doctor_id === who.doctorId
      ) {
        db.prepare("UPDATE share SET access_hash = ? WHERE id = ?").run(sha256(accessId), r.id);
        return { ok: true, accessId, share: row(r.id)! };
      }
      // Never claimed, and over: expired, superseded or cancelled. Claimed once: used.
      if (r.status !== "open") return { ok: false, reason: r.claimer_kind ? "used" : "expired" };
      const doctor = who.kind === "doctor" ? who : null;
      const changed = db
        .prepare(
          `UPDATE share SET status = 'claimed', claimer_kind = ?, claimer_doctor_id = ?, claimer_hospital_id = ?,
             claimer_name = ?, claimer_hospital = ?, access_hash = ?, claimed_at = ?
           WHERE id = ? AND status = 'open' AND claim_until > ?`,
        )
        .run(
          who.kind,
          doctor?.doctorId ?? null,
          doctor?.hospitalId ?? null,
          who.name,
          who.hospital,
          sha256(accessId),
          iso(now),
          r.id,
          iso(now),
        ).changes;
      if (changed === 0) return { ok: false, reason: "used" }; // someone else was faster
      return { ok: true, accessId, share: row(r.id)! };
    },

    /** Her yes or no to a claim, with how it was given and who held the phone. */
    decide(
      patientId: string,
      shareId: string,
      input: ShareDecision,
      by: { accountId: string; role: Role },
    ): Share | "not_found" | "not_pending" {
      const r = hers(patientId, shareId);
      if (!r) return "not_found";
      if (r.status !== "claimed") return "not_pending";
      const now = clock();
      const consent: ShareConsent = {
        given: input.allow,
        method: input.method,
        transcript: input.transcript,
        language: input.language,
        by: by.accountId,
        role: by.role,
        at: iso(now),
      };
      const changed = db
        .prepare(
          `UPDATE share SET status = ?, decided_at = ?, consent_json = ?, expires_at = ?
           WHERE id = ? AND status = 'claimed'`,
        )
        .run(
          input.allow ? "approved" : "declined",
          iso(now),
          JSON.stringify(consent),
          input.allow ? iso(now + ACCESS_MS) : null,
          r.id,
        ).changes;
      return changed ? out(row(r.id)!) : "not_pending";
    },

    /** She stops sharing: an open, claimed or approved share ends at once. */
    revoke(patientId: string, shareId: string): Share | "not_found" | "closed" {
      const r = hers(patientId, shareId);
      if (!r) return "not_found";
      const changed = db
        .prepare(
          "UPDATE share SET status = 'revoked', revoked_at = ? WHERE id = ? AND status IN ('open','claimed','approved')",
        )
        .run(iso(clock()), r.id).changes;
      return changed ? out(row(r.id)!) : "closed";
    },

    /** What the doctor opened, newest first: the visit's or item's own date when one was opened. */
    views(patientId: string, shareId: string): ShareView[] | null {
      if (!hers(patientId, shareId)) return null;
      return (
        db
          .prepare(
            `SELECT v.what, v.at, COALESCE(
               (SELECT visit_date FROM visit WHERE id = v.target_id),
               (SELECT item_date FROM record_item WHERE id = v.target_id)) AS date
             FROM share_view v WHERE v.share_id = ? ORDER BY v.at DESC, v.rowid DESC LIMIT 200`,
          )
          .all(shareId) as { what: string; at: string; date: string | null }[]
      ).flatMap((v) => {
        const what = ShareViewWhat.safeParse(v.what);
        return what.success ? [{ at: v.at, what: what.data, date: v.date }] : [];
      });
    },

    /** The share behind a doctor's access id, with its time-outs applied; null for an unknown id. */
    byAccess(accessId: string): ShareRow | null {
      if (!ACCESS_ID_RE.test(accessId)) return null;
      return fresh(
        db.prepare("SELECT * FROM share WHERE access_hash = ?").get(sha256(accessId)) as ShareRow | undefined,
      );
    },

    /**
     * Whose record this doctor can open now, each with the time that access ends: shares they claimed and the
     * patient approved, not revoked and not past their 24 hours. The doctor's queue marks those rows.
     */
    sharedWith(doctorId: string): Map<string, string> {
      const rows = db
        .prepare(
          `SELECT patient_id, MAX(expires_at) AS until FROM share
            WHERE status = 'approved' AND claimer_doctor_id = ? AND expires_at > ? GROUP BY patient_id`,
        )
        .all(doctorId, iso(clock())) as { patient_id: string; until: string }[];
      return new Map(rows.map((r) => [r.patient_id, r.until]));
    },

    /** One row of her log per doctor-side read. Never the question, the note or any secret. */
    logView(shareId: string, what: ShareViewWhat, targetId: string | null = null): void {
      db.prepare("INSERT INTO share_view (id, share_id, what, target_id, at) VALUES (?, ?, ?, ?, ?)").run(
        randomUUID(),
        shareId,
        what,
        targetId,
        iso(clock()),
      );
    },

    claimer: claimerOf,
  };
  return shares;
}

export type Shares = ReturnType<typeof createShares>;

/**
 * Wrong tries per key in a sliding window. Unlike a rate limit, it is read before the check and
 * counted only after a wrong one, so once the tries are used up even the right code is refused: a 429
 * can't tell a guesser which code was right. Quiet keys are swept once per window.
 */
export function createTries(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  let swept = now();
  const live = (key: string): number[] => {
    const t = now();
    if (t - swept >= windowMs) {
      for (const [k, list] of hits) if (t - (list.at(-1) ?? 0) >= windowMs) hits.delete(k);
      swept = t;
    }
    const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  };
  return {
    /** Tries left for this key now. */
    left: (key: string): number => Math.max(0, limit - live(key).length),
    /** Counts a wrong try; returns the tries left. */
    fail: (key: string): number => {
      const list = live(key);
      list.push(now());
      hits.set(key, list);
      return Math.max(0, limit - list.length);
    },
    /** Keys held right now (for tests). */
    size: () => hits.size,
  };
}

/** What a doctor-side call gets back when the share isn't open to it. */
const STATE_ERROR: Record<Exclude<ShareStatus, "approved">, () => ApiError> = {
  open: () => pending(),
  claimed: () => pending(),
  declined: () =>
    new ApiError(
      403,
      "share_declined",
      "She said no to sharing her record.",
      "If she changes her mind, she can show you a new code.",
    ),
  revoked: () =>
    new ApiError(
      403,
      "share_revoked",
      "She stopped sharing her record.",
      "If she wants to share again, she can show you a new code.",
    ),
  expired: () =>
    new ApiError(403, "share_expired", "This access has ended.", "Ask her to show you a new code."),
};

function pending(): ApiError {
  return new ApiError(
    403,
    "share_pending",
    "She hasn't said yes yet.",
    "Her phone is asking her now, in her language. This page opens when she answers.",
  );
}

export function shareNotFound(): ApiError {
  return new ApiError(
    404,
    "share_not_found",
    "This shared record is not available.",
    "Ask her to show you her code again.",
  );
}

/**
 * The doctor side's gate. The share behind `:accessId` (404 when unknown); for a doctor's claim, this browser
 * must be signed in as that doctor; with `approved`, it must be approved and live, else 403 with its
 * state. The caller writes the view row once the read succeeds.
 */
export function shareFor(c: Context, d: Deps, shares: Shares, opts: { approved: boolean }): ShareRow {
  const r = shares.byAccess(c.req.param("accessId") ?? "");
  if (!r) throw shareNotFound();
  if (r.claimer_kind === "doctor" && doctorSession(c, d)?.doctor.id !== r.claimer_doctor_id)
    throw new ApiError(
      403,
      "share_other_doctor",
      "This record was shared with another doctor's sign-in.",
      "Sign in as the doctor who typed her code, or ask her to show you a new one.",
    );
  if (opts.approved && r.status !== "approved") throw STATE_ERROR[r.status]();
  return r;
}
