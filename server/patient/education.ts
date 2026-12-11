import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ApiError, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { todayIst } from "../db/repos.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { createThread, parseMeta } from "./thread.ts";
import { translateChecked } from "./translate.ts";
import type { Asker } from "./assistant.ts";
import { t } from "../../shared/i18n/t.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import {
  LlmSummary,
  type EducationInput,
  type EducationSource,
  type ThreadMessage,
} from "../../shared/schemas/patient.ts";
import { TOPIC_IDS, TOPIC_TERMS, type TopicId } from "../../shared/patient/topics.ts";
import { leadSentences, verifySummary } from "../../shared/patient/verify-summary.ts";

/**
 * General health information, only after her yes (CH-12.R5, P2.3). Live (with the LLM): only the English topic
 * term goes to the MedlinePlus web service, with a timeout; the LLM summarises the fetched text, and only
 * sentences grounded in it are kept, then said in her language under the checks. Zero keys, or MedlinePlus
 * down: the saved copy shipped with the app (`data/medlineplus.json`, public domain, credited). Either way
 * the reply starts with "This is general information, not from your doctor" and names its source.
 */

const MEDLINEPLUS = "https://wsearch.nlm.nih.gov/ws/query";
const SOURCE = "MedlinePlus (U.S. National Library of Medicine)";
const FETCH_MS = 5000;
const CACHE_MS = 24 * 3600_000;
const TEXT_MAX = 1200;

const SavedTopic = z.object({
  id: z.string(),
  title: z.string(),
  url: z.url(),
  summary: z.string(),
  keywords: z.array(z.string()),
  source: z.string(),
  retrieved: z.string(),
});
type SavedTopic = z.infer<typeof SavedTopic>;

const SAVED: ReadonlyMap<string, SavedTopic> = new Map(
  z
    .array(SavedTopic)
    .parse(
      JSON.parse(readFileSync(fileURLToPath(new URL("./data/medlineplus.json", import.meta.url)), "utf8")),
    )
    .map((x) => [x.id, x]),
);

/** A saved topic, by id. */
export const savedTopic = (id: string): SavedTopic | undefined => SAVED.get(id);

export type HealthTopicPage = { title: string; url: string; summary: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
      : (ENTITIES[e.toLowerCase()] ?? m),
  );

/** MedlinePlus summary HTML → plain lines ("- " for list items), cut at a sentence end near 1200 characters. */
export function plainSummary(html: string): string {
  const text = decode(
    decode(html)
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|h\d|li|ul|ol|div)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  if (text.length <= TEXT_MAX) return text;
  const cut = text.slice(0, TEXT_MAX);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"), cut.lastIndexOf("."));
  return end > 0 ? cut.slice(0, end + 1) : cut;
}

/** The first health topic of a MedlinePlus web-service reply, or null. */
export function parseHealthTopics(xml: string): HealthTopicPage | null {
  const doc = /<document\b[^>]*\burl="([^"]+)"[^>]*>([\s\S]*?)<\/document>/.exec(xml);
  if (!doc) return null;
  const url = decode(doc[1]!);
  if (!/^https:\/\/medlineplus\.gov\/[a-z0-9/_-]+\.html$/i.test(url)) return null;
  const field = (name: string) =>
    new RegExp(`<content name="${name}">([\\s\\S]*?)</content>`).exec(doc[2]!)?.[1] ?? "";
  const title = plainSummary(field("title")).replace(/\n/g, " ");
  const summary = plainSummary(field("FullSummary"));
  return title && summary ? { title, url, summary } : null;
}

export function createEducation(
  d: Deps,
  o: { fetch?: typeof fetch; timeoutMs?: number; now?: () => Date } = {},
) {
  const thread = createThread(d.db);
  const fetchFn: typeof fetch = o.fetch ?? ((input, init) => fetch(input, init));
  const cache = new Map<string, { at: number; page: HealthTopicPage | null }>();
  const now = () => (o.now ? o.now() : new Date());

  /** Only the English topic term leaves the server: no words of hers, no id, no cookie. */
  async function medlinePlus(term: string, signal: AbortSignal): Promise<HealthTopicPage | null> {
    const hit = cache.get(term);
    if (hit && now().getTime() - hit.at < CACHE_MS) return hit.page;
    const url = `${MEDLINEPLUS}?db=healthTopics&term=${encodeURIComponent(term)}&retmax=1`;
    const res = await fetchFn(url, {
      headers: { accept: "application/xml" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(o.timeoutMs ?? FETCH_MS)]),
    });
    if (!res.ok) throw new Error(`medlineplus ${res.status}`);
    const page = parseHealthTopics((await res.text()).slice(0, 500_000));
    cache.set(term, { at: now().getTime(), page });
    return page;
  }

  /** Warning, title in her language, the text (hers, or English with a note), the credit. */
  async function compose(
    who: Asker,
    english: string,
    title: { lang: string; en: string },
  ): Promise<{ text: string; english: string; translated: boolean }> {
    const tr = await translateChecked(d, { english, to: who.lang, signal: who.signal, label: "education" });
    const own = tr.mode === "live" || tr.mode === "same";
    const lines = [
      t("p2.say.educationWarning", who.lang),
      title.lang,
      ...(own ? [tr.text] : [t("p2.say.inEnglish", who.lang), english]),
      t("p2.education.credit", who.lang),
    ];
    const en = [t("p2.say.educationWarning", "en-IN"), title.en, english, t("p2.education.credit", "en-IN")];
    return { text: lines.join("\n"), english: en.join("\n"), translated: own && who.lang !== "en-IN" };
  }

  return {
    async answer(who: Asker, questionId: string, input: EducationInput): Promise<ThreadMessage[]> {
      const q = thread.ofPatient(who.patientId, questionId);
      if (!q || q.kind !== "question")
        throw new ApiError(404, "not_found", "Question not found.", "Reload the conversation.");
      const offered = thread.children(q.id, "answer").some((a) => a.answerKind === "offer");
      if (!offered || q.status !== "offered")
        throw new ApiError(409, "not_offered", "This question was not offered a search.", "Ask it again.");
      const meta = parseMeta(thread.row(q.id)?.meta_json ?? "{}");
      const base = {
        patientId: who.patientId,
        kind: "answer" as const,
        parentId: q.id,
        intent: "education" as const,
      };
      thread.setStatus(q.id, input.yes ? "answered" : "declined");
      if (!input.yes)
        return [
          thread.add({
            ...base,
            lang: who.lang,
            text: t("p2.say.educationDeclined", who.lang),
            english: t("p2.say.educationDeclined", "en-IN"),
            mode: "fixed",
            sources: [{ type: "phrase", key: "p2.say.educationDeclined" }],
            meta: { answerKind: "declined", method: input.method },
          }),
        ];

      const topicId = (TOPIC_IDS as readonly string[]).includes(meta.topicId ?? "")
        ? (meta.topicId as TopicId)
        : null;
      const term = topicId ? TOPIC_TERMS[topicId] : (meta.topicTerm ?? null);
      const titleOf = (fallback: string) => ({
        lang: topicId ? t(`p2.topic.${topicId}`, who.lang) : fallback,
        en: topicId ? t(`p2.topic.${topicId}`, "en-IN") : fallback,
      });
      const source = (
        page: { title: string; url: string },
        saved: boolean,
        retrieved: string,
      ): EducationSource => ({
        type: "education",
        topicId,
        title: page.title,
        url: page.url,
        source: SOURCE,
        retrieved,
        saved,
      });
      const done = (m: ThreadMessage, mode: string) => {
        d.repos.audit.add(
          null,
          "p2_education",
          { patientId: who.patientId, questionId: q.id, topicId, mode },
          `account:${who.accountId}`,
        );
        return [m];
      };

      // Live: MedlinePlus for the term, a summary grounded in what came back.
      if (d.llm && term) {
        try {
          who.spend();
          const page = await medlinePlus(term, who.signal);
          if (page) {
            who.spend();
            const out = await d.llm({
              system: platformPrompt("education"),
              user: JSON.stringify({ topic: term, title: page.title, text: page.summary }),
              schema: LlmSummary,
              label: "p2_education",
              signal: who.signal,
            });
            const kept = verifySummary(page.summary, out.sentences);
            const english = kept.length ? kept.join(" ") : leadSentences(page.summary);
            const c = await compose(who, english, titleOf(page.title));
            return done(
              thread.add({
                ...base,
                lang: who.lang,
                text: c.text,
                english: c.english,
                mode: "live",
                sources: [
                  source(page, false, todayIst(now())),
                  { type: "phrase", key: "p2.say.educationWarning" },
                ],
                meta: { answerKind: "education", ...(topicId ? { topicId } : {}), method: input.method },
              }),
              "live",
            );
          }
        } catch (err) {
          if (err instanceof ApiError) throw err;
          log("warn", "p2_education_live_failed", { error: err instanceof Error ? err.name : "unknown" });
        }
      }

      // The saved copy (zero keys, or MedlinePlus down).
      const saved = topicId ? SAVED.get(topicId) : undefined;
      if (saved) {
        const c = await compose(who, saved.summary, titleOf(saved.title));
        return done(
          thread.add({
            ...base,
            lang: who.lang,
            text: c.text,
            english: c.english,
            mode: "saved",
            sources: [
              source(saved, true, saved.retrieved),
              { type: "phrase", key: "p2.say.educationWarning" },
            ],
            meta: { answerKind: "education", topicId: saved.id, method: input.method },
          }),
          "saved",
        );
      }
      return done(
        thread.add({
          ...base,
          lang: who.lang as LangCode,
          text: t("p2.say.educationNothing", who.lang),
          english: t("p2.say.educationNothing", "en-IN"),
          mode: "fixed",
          sources: [{ type: "phrase", key: "p2.say.educationNothing" }],
          meta: { answerKind: "none", method: input.method },
        }),
        "none",
      );
    },
  };
}
