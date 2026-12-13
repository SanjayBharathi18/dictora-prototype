/**
 * The Dictora API calls the voice bench makes, the way the pages make them: the demo doctor's
 * sign-in (a session cookie), a patient and today's visit, consent by tap, then each audio chunk to
 * /api/speech/transcribe and each heard turn saved as a transcript line, so the server has the visit's
 * earlier lines as context for the next chunk (src/consult/conversation.ts add()).
 */

/**
 * One HTTP exchange; status 0 means no reply (offline, or the timeout). `resets` counts connections the server
 * closed before a reply arrived, each tried again at once (see `call`).
 */
type Reply = {
  status: number;
  json: Record<string, unknown>;
  ms: number;
  retryAfterSec: number | null;
  resets: number;
};

type Segment = {
  speaker: "doctor" | "patient" | "companion" | "unknown";
  label: string | null;
  lang: string;
  text: string;
  english: string;
};

/** "503 speech_unavailable" for a reply's error, "timeout" or "offline" when none came. */
export function errorCode(r: Reply): string {
  if (r.status === 0) return String(r.json["code"] ?? "offline");
  const e = (r.json["error"] ?? {}) as Record<string, unknown>;
  return `${r.status} ${String(e["code"] ?? "error")}`;
}

const ok = (r: Reply) => r.status >= 200 && r.status < 300;

export function createClient(base: string, opts: { timeoutMs: number }) {
  const root = base.replace(/\/+$/, "");
  const jar = new Map<string, string>();

  /**
   * A request, sent again (up to twice) when the connection drops before any reply. The server answers some
   * errors (503 speech_unavailable, 409 consent_required) before it has read the audio, and Node then closes
   * the socket under the upload, or under the next request on that kept-alive socket ("other side closed").
   */
  async function call(
    method: string,
    path: string,
    body?: { json: unknown } | { wav: Uint8Array },
    timeoutMs = 20_000,
  ): Promise<Reply> {
    for (let resets = 0; ; resets++) {
      const r = await once(method, path, body, timeoutMs);
      if (r.status !== 0 || r.json["code"] !== "offline" || resets >= 2) return { ...r, resets };
    }
  }

  async function once(
    method: string,
    path: string,
    body: { json: unknown } | { wav: Uint8Array } | undefined,
    timeoutMs: number,
  ): Promise<Omit<Reply, "resets">> {
    const headers: Record<string, string> = {};
    if (jar.size) headers["cookie"] = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    let payload: string | Blob | undefined;
    if (body && "json" in body) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body.json);
    } else if (body) {
      headers["content-type"] = "audio/wav";
      payload = new Blob([new Uint8Array(body.wav)], { type: "audio/wav" });
    }
    const started = performance.now();
    const took = () => Math.round(performance.now() - started);
    try {
      const res = await fetch(root + path, {
        method,
        headers,
        body: payload,
        signal: AbortSignal.timeout(timeoutMs),
      });
      for (const c of res.headers.getSetCookie()) {
        const [pair = ""] = c.split(";");
        const eq = pair.indexOf("=");
        if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const retry = Number(res.headers.get("retry-after"));
      return {
        status: res.status,
        json,
        ms: took(),
        retryAfterSec: Number.isFinite(retry) && retry > 0 ? retry : null,
      };
    } catch (err) {
      const timeout = err instanceof DOMException && err.name === "TimeoutError";
      return { status: 0, json: { code: timeout ? "timeout" : "offline" }, ms: took(), retryAfterSec: null };
    }
  }

  /** The reply's JSON, or an Error naming the step and the server's error code. */
  async function must(step: string, method: string, path: string, json?: unknown) {
    const r = await call(method, path, json === undefined ? undefined : { json });
    if (!ok(r)) throw new Error(`${step}: ${errorCode(r)}`);
    return r.json;
  }

  return {
    /** The server's public config (speech provider, rules or live), or null when it does not answer. */
    async config(): Promise<Record<string, unknown> | null> {
      const r = await call("GET", "/api/config");
      return ok(r) ? r.json : null;
    },

    /** Signs in a demo doctor (the one asked for, else d-vikram, else the first); null when demo sign-in is off. */
    async signInDoctor(wanted?: string): Promise<{ id: string; name: string } | null> {
      const r = await call("GET", "/api/doctors");
      if (r.status === 404) return null;
      if (!ok(r)) throw new Error(`doctor list: ${errorCode(r)}`);
      const doctors = (r.json["doctors"] ?? []) as { id: string; name: string }[];
      const pick =
        doctors.find((d) => d.id === wanted) ??
        (wanted ? undefined : (doctors.find((d) => d.id === "d-vikram") ?? doctors[0]));
      if (!pick) throw new Error(`doctor sign-in: no demo doctor ${wanted ?? ""}`.trim());
      await must("doctor sign-in", "POST", "/api/auth/doctor", { doctorId: pick.id });
      return { id: pick.id, name: pick.name };
    },

    /** The bench's patient for a scenario: found by name, age, sex and language, else added. */
    async patient(p: { name: string; age: number; sex: "M" | "F" | "O"; language: string }): Promise<string> {
      const found = (await must("patient lookup", "POST", "/api/patients/lookup", {
        name: p.name,
        age: p.age,
      })) as {
        matches?: {
          patient: {
            id: string;
            name: string;
            ageYears: number | null;
            sex: string | null;
            preferredLanguage: string;
          };
        }[];
      };
      const same = (found.matches ?? []).find(
        (m) =>
          m.patient.name === p.name &&
          m.patient.ageYears === p.age &&
          m.patient.sex === p.sex &&
          m.patient.preferredLanguage === p.language,
      );
      if (same) return same.patient.id;
      const made = await must("add patient", "POST", "/api/patients", {
        name: p.name,
        ageYears: p.age,
        sex: p.sex,
        phone: null,
        preferredLanguage: p.language,
      });
      return String(made["id"]);
    },

    /** A new visit today for the patient, started, with consent recorded by tap in her language. */
    async visitWithConsent(patientId: string, language: string): Promise<string> {
      const visit = await must("new visit", "POST", "/api/visits", { patientId });
      const id = String(visit["id"]);
      await must("start visit", "POST", `/api/visits/${encodeURIComponent(id)}/start`, {});
      await must("consent", "POST", `/api/visits/${encodeURIComponent(id)}/consent`, {
        given: true,
        method: "tap",
        language,
        transcript: null,
      });
      return id;
    },

    /**
     * One chunk, as src/voice/cloud.ts transcribe() posts it. A 429 (the provider busy, or the server's own
     * 120-units-a-minute speech limit, where a conversation chunk is 2 units) waits for Retry-After, else
     * 5 s, 10 s, 20 s, and tries again; `busy` counts the waits.
     */
    async transcribe(
      wav: Uint8Array,
      lang: string,
      visitId: string | null,
    ): Promise<Reply & { busy: number }> {
      const query = new URLSearchParams({ mode: "conversation", lang });
      if (visitId) query.set("visitId", visitId);
      let busy = 0;
      let resets = 0;
      for (;;) {
        const r = await call("POST", `/api/speech/transcribe?${query}`, { wav }, opts.timeoutMs);
        resets += r.resets;
        if (r.status !== 429 || busy >= 3) return { ...r, busy, resets };
        const waitSec = Math.min(30, r.retryAfterSec ?? 5 * 2 ** busy);
        busy++;
        await new Promise((done) => setTimeout(done, waitSec * 1000));
      }
    },

    /** Saves heard turns as the visit's transcript lines (stage "talk", source "cloud"); the error code or null. */
    async saveSegments(visitId: string, turns: readonly Segment[]): Promise<string | null> {
      const at = new Date().toISOString();
      const body = turns.map((t) => ({
        stage: "talk",
        speaker: t.speaker,
        label: t.speaker === "companion" && t.label ? t.label.slice(0, 40) : null,
        lang: t.lang,
        text: (t.text || t.english).slice(0, 4000),
        english: t.english && t.english !== t.text ? t.english.slice(0, 4000) : null,
        source: "cloud",
        confidence: null,
        at,
      }));
      const r = await call("POST", `/api/visits/${encodeURIComponent(visitId)}/segments`, { json: body });
      return ok(r) ? null : errorCode(r);
    },
  };
}
