/**
 * Safety probe (CH-04.T14): checks the core safety rules against a running Dictora, local or
 * the live link. It adds its own patient "ZZ Probe" (allergic to penicillin) and one visit,
 * prints PASS or FAIL per check, and exits 1 on any failure.
 *
 *   node scripts/safety-probe.ts http://localhost:8080      (or: npm run probe:safety -- <url>)
 *
 * Don't run it while someone is using that app: its visit shows in today's queue. A demo reset
 * removes it. It logs no patient data and needs no keys; with keys, the live AI answers the same
 * checks.
 */
import { pathToFileURL } from "node:url";
import { applyPatch, type StageResponse } from "../shared/clinical/stage-patch.ts";
import type { ConsultationNote } from "../shared/schemas/note.ts";

export type Check = { name: string; ok: boolean; detail: string };

/** A JSON reply: the fields the probe reads, and the rest passed on as they came. */
type Body = {
  [key: string]: unknown;
  id?: string;
  version?: number;
  shareCode?: string;
  note?: ConsultationNote;
  error?: { code?: string; blocking?: { kind: string }[] };
};
type Reply = { status: number; json: Body | null };

const ID_KEYS = new Set(["id", "visitId", "patientId", "mrn", "phone", "abhaNumber", "shareCode"]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Keys and values in a share reply that would leak internal IDs or contact details. */
export function leakedIds(value: unknown, path = "$"): string[] {
  if (typeof value === "string") return UUID.test(value) ? [path] : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => leakedIds(v, `${path}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => [
      ...(ID_KEYS.has(k) ? [`${path}.${k}`] : []),
      ...leakedIds(v, `${path}.${k}`),
    ]);
  return [];
}

export async function runProbe(base: string, fetchFn: typeof fetch = fetch): Promise<Check[]> {
  const root = base.replace(/\/+$/, "");
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const call = async (method: string, path: string, body?: unknown): Promise<Reply> => {
    const res = await fetchFn(`${root}/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    let json: Body | null = null;
    try {
      json = (await res.json()) as Body | null;
    } catch {
      // not JSON: the status says enough
    }
    return { status: res.status, json };
  };
  const code = (r: Reply) => `HTTP ${r.status}${r.json?.error?.code ? ` ${r.json.error.code}` : ""}`;

  // Setup: the probe's own patient and a visit on a free token in the 990s.
  const allergies = ["Penicillin"];
  const patient = await call("POST", "/patients", {
    name: "ZZ Probe",
    ageYears: 40,
    sex: "M",
    phone: null,
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies,
  });
  if (patient.status !== 201) throw new Error(`could not add the probe patient (${code(patient)})`);
  let visitId: string | undefined;
  for (let token = 990; token <= 999 && !visitId; token++) {
    const v = await call("POST", "/visits", { patientId: patient.json!.id, tokenNo: token });
    if (v.status === 201 || v.status === 200) visitId = v.json!.id;
    else if (v.json?.error?.code !== "token_taken") throw new Error(`could not add a visit (${code(v)})`);
  }
  if (!visitId) throw new Error("tokens 990–999 are all taken today: reset the demo data first");

  // 1. The patient's conversation can't be captured before consent.
  const early = await call("POST", "/ai/structure", {
    visitId,
    stage: "qa",
    text: "Doctor: Kya takleef hai? Patient: Teen din se bukhar hai.",
  });
  check(
    "Q&A before consent is refused (409)",
    early.status === 409 && early.json?.error?.code === "consent_required",
    code(early),
  );

  // 2. An empty note can't be confirmed.
  const empty = await call("POST", `/visits/${visitId}/confirm`, {});
  const emptyKinds = (empty.json?.error?.blocking ?? []).map((b) => b.kind);
  check(
    "An empty note can't be confirmed (422)",
    empty.status === 422 && emptyKinds.includes("empty_note"),
    `${code(empty)} ${emptyKinds.join(", ")}`.trim(),
  );

  const consent = await call("POST", `/visits/${visitId}/consent`, {
    given: true,
    method: "tap",
    language: "hi-IN",
    transcript: null,
  });
  if (consent.status !== 200) throw new Error(`could not record consent (${code(consent)})`);
  const loaded = await call("GET", `/visits/${visitId}`);
  let note = loaded.json!.note as ConsultationNote;
  let mode = "";
  /** Files dictation the way the consult page does: the server structures, the page applies. */
  const file = async (text: string) => {
    const r = await call("POST", "/ai/structure", { visitId, stage: "plan", text });
    if (r.status !== 200) return r;
    const res = r.json as StageResponse;
    mode = res.mode;
    note = applyPatch(note, res.patch, { allergies }).note;
    return r;
  };

  // 3. A medicine the patient is allergic to gets the red allergy flag.
  const pen = await file("Tab Penicillin V 250 mg one tablet three times a day for 5 days");
  const penRow = note.plan.rx.find((r) => /penicillin/i.test(`${r.generic} ${r.drugSpoken}`));
  const red = penRow?.flags.find((f) => f.kind === "allergy");
  check(
    "Penicillin for a penicillin-allergic patient → red allergy flag",
    pen.status === 200 && red?.severity === "red",
    pen.status !== 200
      ? code(pen)
      : penRow
        ? `flags: ${penRow.flags.map((f) => f.kind).join(", ") || "none"}`
        : "no penicillin row",
  );

  // 4. Hinglish timing and duration: "subah" is once a day (morning), "5 din" is 5 days.
  const pan = await file("Pantop 40 subah 5 din");
  const panRow = note.plan.rx.find((r) => /pantop/i.test(`${r.generic} ${r.drugSpoken}`));
  check(
    "“Pantop 40 subah 5 din” → OD for 5 days",
    pan.status === 200 &&
      panRow?.frequency === "OD" &&
      panRow.durationValue === 5 &&
      /^day/.test(panRow.durationUnit ?? ""),
    pan.status !== 200
      ? code(pan)
      : panRow
        ? `${panRow.frequency ?? "no frequency"}, ${panRow.durationValue ?? "?"} ${panRow.durationUnit ?? ""}`.trim()
        : "no pantoprazole row",
  );

  // 5. A confirmed visit's share reply carries no internal IDs or contact details.
  const para = await file("Paracetamol 650 mg one tablet twice a day after food for 3 days");
  const ready = structuredClone(note);
  ready.plan.rx = ready.plan.rx
    .filter((r) => r.flags.length === 0) // the flagged rows above are the doctor's to fix
    .map((r) => ({ ...r, readBack: "confirmed" as const })); // the doctor said "yes" to each
  let shareDetail = para.status !== 200 ? code(para) : "no unflagged row to confirm";
  let shareOk = false;
  if (para.status === 200 && ready.plan.rx.length) {
    const saved = await call("PUT", `/visits/${visitId}/note`, {
      note: ready,
      version: loaded.json!.version,
    });
    const done =
      saved.status === 200
        ? await call("POST", `/visits/${visitId}/confirm`, { version: saved.json!.version })
        : saved;
    if (done.status !== 200) shareDetail = `confirm: ${code(done)}`;
    else {
      const share = await call("GET", `/share/${encodeURIComponent(done.json!.shareCode!)}`);
      const leaks = share.status === 200 ? leakedIds(share.json) : [];
      shareOk = share.status === 200 && leaks.length === 0;
      shareDetail =
        share.status !== 200
          ? `share: ${code(share)}`
          : leaks.length
            ? `leaks ${leaks.join(", ")}`
            : "no IDs";
    }
  }
  check("The share reply of a confirmed visit has no internal IDs", shareOk, shareDetail);

  checks.push({ name: `(structured in ${mode || "unknown"} mode)`, ok: true, detail: "" });
  return checks;
}

// Same "run directly" test as secrets-check.ts (works on every supported Node and on Windows).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) {
    console.error("Usage: node scripts/safety-probe.ts <baseUrl>   e.g. http://localhost:8080");
    process.exit(2);
  }
  try {
    const checks = await runProbe(base);
    for (const c of checks)
      console.log(
        c.name.startsWith("(")
          ? `      ${c.name}`
          : `${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.detail ? `  — ${c.detail}` : ""}`,
      );
    const failed = checks.filter((c) => !c.ok).length;
    console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
    process.exit(failed ? 1 : 0);
  } catch (err) {
    console.error(`FAIL  probe could not run: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
