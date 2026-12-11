import { z } from "zod";
import type { Deps } from "../http.ts";
import { nowIso } from "../db/repos.ts";
import { log } from "../log.ts";
import { LlmUnusable } from "../ai/llm.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { isGrounded } from "../../shared/clinical/verify.ts";
import { drugsIn, type LiveLoop } from "../../shared/record/open-loops.ts";
import { rxText } from "../../shared/record/chunks.ts";
import type { RecordVisit } from "../../shared/record/view.ts";

/**
 * Live extraction of stopped medicines and watch-fors, per visit (CH-10.R4.2). With an LLM key, each visit's
 * doctor-said words go to the LLM once; a find is kept only if its `sourceText` is grounded in those words
 * (`isGrounded`), a stopped drug is named in it, and a reason is in it too. Results are cached in
 * `visit_extract` per visit and note version; a failure is cached as `failed` and tried again after 10 min.
 * With zero keys nothing is called and the rules in `open-loops.ts` stand alone ("Rules mode").
 */

/** The whole extraction (all visits, in parallel) finishes within this; then the brief goes out with rules. */
export const EXTRACT_MS = 8000;
const RETRY_FAILED_MS = 10 * 60_000;

/** What the LLM returns (prompts/runtime/platform/extract.md). */
export const LlmLoops = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(["stopped", "watch"]),
        drug: z.string().max(80).nullable(),
        reason: z.string().max(300).nullable(),
        sourceText: z.string().min(1).max(500),
      }),
    )
    .max(20),
});
export type LlmLoops = z.infer<typeof LlmLoops>;

const Cached = z.array(
  z.object({
    kind: z.enum(["stopped", "watch"]),
    drug: z.string().nullable(),
    reason: z.string().nullable(),
    text: z.string(),
    sourceText: z.string(),
  }),
);

/** The doctor's own words in a visit (advice, prescriptions as said, the doctor's transcript lines). */
export function doctorText(v: RecordVisit): string {
  const n = v.note;
  return [
    ...n.plan.advice.flatMap((a) => [a.text, a.sourceText]),
    ...n.plan.rx.map((r) => r.sourceText),
    ...(n.plan.followUp ? [n.plan.followUp.sourceText] : []),
    ...v.transcript.filter((l) => l.speaker === "doctor").flatMap((l) => [l.text, l.english ?? ""]),
  ]
    .filter((x) => x.trim())
    .join("\n");
}

/**
 * Keeps a find only when the doctor said it: its `sourceText` is grounded in their words; a stopped drug is
 * named in that sourceText; a reason is grounded in it (else dropped). A watch-for is shown in the doctor's
 * own words (its sourceText), never in the model's.
 */
export function groundLoops(items: LlmLoops["items"], said: string): LiveLoop[] {
  return items.flatMap((it): LiveLoop[] => {
    const sourceText = it.sourceText.trim();
    if (!isGrounded(sourceText, said)) return [];
    const reason = it.reason?.trim() && isGrounded(it.reason, sourceText) ? it.reason.trim() : null;
    if (it.kind === "watch")
      return [{ kind: "watch", drug: null, reason: null, text: sourceText, sourceText }];
    const drug = it.drug?.trim();
    if (!drug || !drugsIn(sourceText, [drug]).some((h) => h.name.toLowerCase() === drug.toLowerCase()))
      return [];
    return [{ kind: "stopped", drug, reason, text: sourceText, sourceText }];
  });
}

/** The visit as the prompt sees it: the doctor's words only, numbered, in English with the words as said. */
function promptInput(v: RecordVisit): string {
  const lines = v.transcript
    .filter((l) => l.speaker === "doctor")
    .map((l) =>
      l.english?.trim() && l.english.trim() !== l.text.trim()
        ? `${l.english.trim()} [said: ${l.text}]`
        : l.text,
    );
  return JSON.stringify({
    visitDate: v.date,
    advice: v.note.plan.advice.map((a) => ({ text: a.text, said: a.sourceText })),
    prescriptions: v.note.plan.rx.map((r) => rxText(r)),
    doctorSaid: lines,
  });
}

export type LiveExtraction = {
  live: Map<string, LiveLoop[]>;
  /** `live` when every visit has a live result, `rules` when none has, `partial` otherwise. */
  extraction: "rules" | "live" | "partial";
};

/**
 * The live finds of each visit, from the cache or the LLM. `allow(n)` asks the AI rate limit for `n` calls
 * first; refused, the brief goes out with rules only. Never throws.
 */
export async function liveLoops(
  d: Deps,
  visits: readonly RecordVisit[],
  signal: AbortSignal,
  allow: (calls: number) => boolean = () => true,
): Promise<LiveExtraction> {
  const live = new Map<string, LiveLoop[]>();
  if (!d.llm || d.cfg.llmMode !== "live" || !visits.length) return { live, extraction: "rules" };
  const llm = d.llm;
  const get = d.db.prepare(
    "SELECT mode, items_json, created_at FROM visit_extract WHERE visit_id = ? AND note_version = ?",
  );
  const put = d.db.prepare(
    "INSERT OR REPLACE INTO visit_extract (visit_id, note_version, mode, items_json, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  const todo: RecordVisit[] = [];
  for (const v of visits) {
    const hit = get.get(v.id, v.noteVersion) as
      { mode: string; items_json: string; created_at: string } | undefined;
    if (hit?.mode === "live") {
      const items = (() => {
        try {
          const parsed = Cached.safeParse(JSON.parse(hit.items_json));
          return parsed.success ? parsed.data : null;
        } catch {
          return null;
        }
      })();
      if (items) {
        live.set(v.id, items);
        continue;
      }
    }
    if (hit?.mode === "failed" && Date.now() - Date.parse(hit.created_at) < RETRY_FAILED_MS) continue;
    if (!doctorText(v)) {
      put.run(v.id, v.noteVersion, "live", "[]", nowIso());
      live.set(v.id, []);
      continue;
    }
    todo.push(v);
  }
  if (todo.length && allow(todo.length)) {
    const system = platformPrompt("extract");
    await Promise.all(
      todo.map(async (v) => {
        try {
          const out = await llm({
            system,
            user: promptInput(v),
            schema: LlmLoops,
            label: "extract_loops",
            signal,
          });
          const items = groundLoops(out.items, doctorText(v));
          put.run(v.id, v.noteVersion, "live", JSON.stringify(items), nowIso());
          live.set(v.id, items);
        } catch (e) {
          put.run(v.id, v.noteVersion, "failed", "[]", nowIso());
          log("warn", "extract_failed", {
            visitId: v.id,
            reason: e instanceof LlmUnusable ? "unusable" : signal.aborted ? "timeout" : "error",
          });
        }
      }),
    );
  }
  const done = visits.filter((v) => live.has(v.id)).length;
  return { live, extraction: done === visits.length ? "live" : done === 0 ? "rules" : "partial" };
}
