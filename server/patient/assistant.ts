import { ApiError, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { todayIst } from "../db/repos.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { askRecord } from "../record/ask.ts";
import { createThread, type Meta } from "./thread.ts";
import { herDoctors, herMedicines, loadRecordData } from "./record-data.ts";
import { toEnglish, translateChecked } from "./translate.ts";
import { t } from "../../shared/i18n/t.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { SourceKey } from "../../shared/schemas/platform.ts";
import type { AskResult } from "../../shared/schemas/ask.ts";
import {
  Feeling,
  LlmIntent,
  type AskInput,
  type AskNext,
  type AskReply,
  type EmergencyKind,
  type FeelingInput,
  type RecordSource,
  type ThreadMessage,
  type ThreadResponse,
  type ThreadSource,
} from "../../shared/schemas/patient.ts";
import { detectEmergency } from "../../shared/patient/emergency.ts";
import { classifyIntent, mergeIntent, type IntentResult } from "../../shared/patient/intent.ts";
import { looksEnglish } from "../../shared/patient/phrases.ts";
import { feelingAskFrom, parseFeeling } from "../../shared/patient/feeling.ts";
import { topicFromTerm } from "../../shared/patient/topics.ts";
import { forwardTarget, templateAnswer, treatmentQuotes } from "../../shared/patient/answer-templates.ts";
import type { RecordData } from "../../shared/patient/record-lines.ts";
import type { MedicineTerms } from "../../shared/patient/drug-classes.ts";

/**
 * The assistant's pipeline (CH-12, platform.md §4.2): emergency rules → her English → intent → an answer from
 * her record, a forward to her doctor, the offer to search, or a fixed reply. Every reply is a `thread_message`
 * row with sources or a fixed phrase (C15). No AI runs for an emergency (C17); a treatment question is never
 * answered (C16). Her words, the doctor's and the topic are never logged.
 */

/** Who asks, in which language she reads, and the route's limits. */
export type Asker = {
  patientId: string;
  accountId: string;
  /** The language replies are in: the app's language for the one asking. */
  lang: LangCode;
  signal: AbortSignal;
  /** Counts an outbound AI or speech call against the caller's limit (429 when over). Never for emergencies. */
  spend: () => void;
};

const phrase = (key: string): ThreadSource => ({ type: "phrase", key });
const say = (key: string, lang: LangCode, vars: Record<string, string> = {}) => ({
  text: t(key, lang, vars),
  english: t(key, "en-IN", vars),
});

/** A general English topic term the LLM gave, if it is one (a few plain words, nothing personal). */
function safeTerm(term: string | null | undefined): string | null {
  const v = term?.trim().toLowerCase() ?? "";
  return /^[a-z][a-z0-9 '-]{1,59}$/.test(v) && v.split(/\s+/).length <= 5 ? v : null;
}

/** Rules on her words and on her English together: `treatment` from either wins; else hers, unless "other". */
function combine(own: IntentResult, eng: IntentResult | null): IntentResult {
  if (!eng) return own;
  const terms: MedicineTerms = {
    classes: [...new Set([...own.terms.classes, ...eng.terms.classes])],
    names: [...new Set([...own.terms.names, ...eng.terms.names])],
  };
  const pick =
    own.intent === "treatment" ? own : eng.intent === "treatment" ? eng : own.intent !== "other" ? own : eng;
  return { ...pick, terms, topic: pick.topic ?? own.topic ?? eng.topic };
}

/** A citation of the ask engine as a source of her thread, or null when its label key is unknown. */
function citationSource(c: AskResult["citations"][number], data: RecordData): RecordSource | null {
  const key = SourceKey.safeParse(c.sourceKey);
  if (!key.success) return null;
  const visit = data.visits.find((v) => v.visitId === c.visitId);
  return {
    type: "record",
    sourceKey: key.data,
    doctor: c.doctor,
    hospital: visit?.hospital ?? null,
    date: c.date,
    quote: c.quote,
    visitId: c.visitId,
    itemId: c.itemId,
  };
}

/** `askRecord` is the ask engine (CH-10); a test gives a fake one. */
export function createAssistant(d: Deps, opts: { askRecord?: typeof askRecord } = {}) {
  const thread = createThread(d.db);
  const askEngine = opts.askRecord ?? askRecord;

  /** The fixed reply, an alert to each of her doctors, an audit event. Database only: nothing can fail it. */
  function emergency(
    who: Asker,
    q: { text: string; lang: LangCode; english: string | null; meta: Meta },
    kind: EmergencyKind,
    data: RecordData,
  ): AskReply {
    const question = thread.add({
      patientId: who.patientId,
      kind: "question",
      byAccount: who.accountId,
      lang: q.lang,
      text: q.text,
      english: q.english,
      intent: "emergency",
      status: "emergency",
      meta: { ...q.meta, emergency: kind },
    });
    const keys = kind === "self_harm" ? ["p2.say.emergency", "p2.say.selfHarm"] : ["p2.say.emergency"];
    const answer = thread.add({
      patientId: who.patientId,
      kind: "answer",
      parentId: question.id,
      lang: who.lang,
      text: keys.map((k) => t(k, who.lang)).join("\n"),
      english: keys.map((k) => t(k, "en-IN")).join("\n"),
      intent: "emergency",
      mode: "fixed",
      sources: keys.map(phrase),
      meta: { answerKind: "emergency", emergency: kind },
    });
    const doctors = herDoctors(data);
    for (const doc of doctors)
      thread.add({
        patientId: who.patientId,
        kind: "alert",
        parentId: question.id,
        byAccount: who.accountId,
        doctorId: doc.doctorId,
        visitId: doc.visitId,
        lang: q.lang,
        text: q.text,
        english: q.english,
        intent: "emergency",
        status: "new",
        meta: { emergency: kind },
      });
    d.repos.audit.add(
      null,
      "p2_emergency",
      { patientId: who.patientId, questionId: question.id, kind, alerts: doctors.length },
      `account:${who.accountId}`,
    );
    log("info", "p2_emergency", { kind, alerts: doctors.length });
    return { question, replies: [answer], next: null };
  }

  /** Sends a question to the doctor of the relevant visit, with the lines of her record that go with it. */
  function forward(
    who: Asker,
    question: ThreadMessage,
    terms: MedicineTerms,
    data: RecordData,
  ): ThreadMessage[] {
    const target = forwardTarget(terms, data);
    if (!target?.doctorId) {
      thread.setStatus(question.id, "no_doctor");
      const s = say("p2.say.noDoctor", who.lang);
      return [
        thread.add({
          patientId: who.patientId,
          kind: "answer",
          parentId: question.id,
          lang: who.lang,
          ...s,
          intent: "treatment",
          mode: "fixed",
          sources: [phrase("p2.say.noDoctor")],
          meta: { answerKind: "forwarded" },
        }),
      ];
    }
    const quotes = treatmentQuotes({
      text: question.text,
      english: question.english,
      terms,
      data,
      recipient: { hospitalId: target.hospitalId },
    });
    thread.add({
      patientId: who.patientId,
      kind: "forward",
      parentId: question.id,
      byAccount: who.accountId,
      doctorId: target.doctorId,
      visitId: target.visitId,
      lang: question.lang,
      text: question.text,
      english: question.english,
      intent: "treatment",
      status: "open",
      sources: quotes,
    });
    thread.setStatus(question.id, "forwarded");
    d.repos.audit.add(
      target.visitId,
      "p2_forward",
      { patientId: who.patientId, questionId: question.id, doctorId: target.doctorId, quotes: quotes.length },
      `account:${who.accountId}`,
    );
    const doctor = target.doctor ?? t("label.a_doctor", who.lang);
    return [
      thread.add({
        patientId: who.patientId,
        kind: "answer",
        parentId: question.id,
        doctorId: target.doctorId,
        lang: who.lang,
        text: t("p2.say.forwarded", who.lang, { doctor }),
        english: t("p2.say.forwarded", "en-IN", { doctor: target.doctor ?? "your doctor" }),
        intent: "treatment",
        mode: "fixed",
        sources: [phrase("p2.say.forwarded"), ...quotes],
        meta: { answerKind: "forwarded" },
      }),
    ];
  }

  /** A record question: the ask engine with a key (translated under the checks), else the templates. */
  async function recordAnswer(
    who: Asker,
    question: ThreadMessage,
    terms: MedicineTerms,
    data: RecordData,
  ): Promise<{ replies: ThreadMessage[]; next: AskNext | null }> {
    const base = {
      patientId: who.patientId,
      kind: "answer" as const,
      parentId: question.id,
      intent: "record" as const,
    };
    let englishOnly: { english: string; sources: RecordSource[] } | null = null;
    if (d.llm) {
      try {
        who.spend();
        const res = await askEngine(d, {
          patientId: who.patientId,
          question: question.english ?? question.text,
          audience: "patient",
          lang: who.lang,
          signal: who.signal,
        });
        const sources = res.citations.flatMap((c) => citationSource(c, data) ?? []);
        if (res.mode === "live" && !res.unanswerable && res.answer.trim() && sources.length) {
          const ids = new Set(res.citations.map((c) => c.itemId));
          const visits = data.visits.filter((v) => res.citations.some((c) => c.visitId === v.visitId));
          const tr = await translateChecked(d, {
            english: res.answer,
            to: who.lang,
            rx: visits.flatMap((v) => v.rx.filter((rx) => ids.has(rx.id))),
            advice: visits.flatMap((v) => v.advice),
            signal: who.signal,
            label: "answer",
          });
          if (tr.mode === "live" || tr.mode === "same") {
            const answer = thread.add({
              ...base,
              lang: who.lang,
              text: tr.text,
              english: res.answer.trim(),
              mode: "live",
              sources,
              meta: { answerKind: "record" },
            });
            thread.setStatus(question.id, "answered");
            return { replies: [answer], next: null };
          }
          englishOnly = { english: res.answer.trim(), sources };
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
        log("warn", "p2_ask_record_failed", { error: err instanceof Error ? err.name : "unknown" });
      }
    }
    const tpl = templateAnswer({
      text: question.text,
      english: question.english,
      terms,
      data,
      lang: who.lang,
      today: todayIst(),
    });
    if (tpl.kind === "nothing" && englishOnly) {
      // The ask engine answered, but no translation passed the checks: its English, labelled as such.
      const answer = thread.add({
        ...base,
        lang: "en-IN",
        text: englishOnly.english,
        english: englishOnly.english,
        mode: "live",
        sources: englishOnly.sources,
        meta: { answerKind: "record" },
      });
      thread.setStatus(question.id, "answered");
      return { replies: [answer], next: null };
    }
    const nothing = tpl.kind === "nothing";
    const answer = thread.add({
      ...base,
      lang: who.lang,
      text: tpl.text,
      english: tpl.english,
      mode: "rules",
      sources: nothing ? [phrase("p2.say.notFound")] : tpl.sources,
      meta: { answerKind: nothing ? "none" : "record" },
    });
    thread.setStatus(question.id, nothing ? "offered" : "answered");
    return { replies: [answer], next: nothing ? "offer_forward" : null };
  }

  const assistant = {
    /** Her thread, today's feeling and what the daily question names, and replies she has not seen. */
    view(patientId: string): ThreadResponse {
      const messages = thread.list(patientId);
      const today = todayIst();
      const todays = messages
        .filter((m) => m.kind === "feeling" && todayIst(new Date(m.at)) === today)
        .at(-1);
      const data = loadRecordData(d, patientId);
      return {
        messages,
        feeling: {
          today: Feeling.safeParse(todays?.text).data ?? null,
          ask: feelingAskFrom(data.visits.flatMap((v) => v.diagnoses.map((x) => x.text))),
        },
        unseenReplies: messages.filter((m) => m.kind === "reply" && !m.seen).length,
      };
    },

    async ask(who: Asker, input: AskInput): Promise<AskReply> {
      const text = input.text.trim();
      const qLang: LangCode = looksEnglish(text) ? "en-IN" : who.lang;
      const heard = input.heardEnglish?.trim() || null;
      let english: string | null = qLang === "en-IN" ? text : heard;
      const meta: Meta = {
        method: input.method,
        ...(english ? { englishVia: qLang === "en-IN" ? "same" : "stt" } : {}),
      };
      const data = loadRecordData(d, who.patientId);
      const q = () => ({ text, lang: qLang, english, meta });

      // 1. Emergency rules first, on her words and on the speech-to-text English: no AI, no limit (C17).
      const hit = detectEmergency(text) ?? (heard ? detectEmergency(heard) : null);
      if (hit) return emergency(who, q(), hit.kind, data);

      // 2. Her English from the speech service, and the emergency rules on it too.
      if (!english && d.speech && qLang !== "en-IN") {
        who.spend();
        english = await toEnglish(d, text, who.lang, who.signal);
        if (english) {
          meta.englishVia = "speech";
          const second = detectEmergency(english);
          if (second) return emergency(who, q(), second.kind, data);
        }
      }

      // 3. Intent: rules on her words and her English; then the LLM, which may only raise it to treatment.
      const ctx = { herMedicines: herMedicines(data) };
      const rules = combine(classifyIntent(text, ctx), english ? classifyIntent(english, ctx) : null);
      let llm: LlmIntent | null = null;
      if (d.llm && rules.intent !== "treatment") {
        try {
          who.spend();
          llm = await d.llm({
            system: platformPrompt("intent"),
            user: JSON.stringify({ question: text, english }),
            schema: LlmIntent,
            label: "p2_intent",
            signal: who.signal,
          });
        } catch (err) {
          if (err instanceof ApiError) throw err;
          log("warn", "p2_intent_failed", { error: err instanceof Error ? err.name : "unknown" });
        }
        if (llm && !english && llm.english.trim()) {
          english = llm.english.trim();
          meta.englishVia = "llm";
          const second = detectEmergency(english);
          if (second) return emergency(who, q(), second.kind, data);
        }
      }
      const intent = mergeIntent(rules, llm);
      const topicTerm = safeTerm(llm?.topic);
      const topic = rules.topic ?? (topicTerm ? topicFromTerm(topicTerm) : null);
      log("info", "p2_ask", { intent, rules: rules.reason, llm: llm?.intent ?? null, method: input.method });

      const question = thread.add({
        patientId: who.patientId,
        kind: "question",
        byAccount: who.accountId,
        lang: qLang,
        text,
        english,
        intent,
        status: "open",
        meta: {
          ...meta,
          ...(intent === "education" && topic ? { topicId: topic } : {}),
          ...(intent === "education" && !topic && topicTerm ? { topicTerm } : {}),
        },
      });
      const done = (replies: ThreadMessage[], next: AskNext | null = null): AskReply => ({
        question: thread.get(question.id) ?? question,
        replies,
        next,
      });

      if (intent === "treatment") return done(forward(who, question, rules.terms, data));
      if (intent === "record") {
        const r = await recordAnswer(who, question, rules.terms, data);
        return done(r.replies, r.next);
      }
      if (intent === "education") {
        thread.setStatus(question.id, "offered");
        const offer = thread.add({
          patientId: who.patientId,
          kind: "answer",
          parentId: question.id,
          lang: who.lang,
          ...say("p2.say.offerEducation", who.lang),
          intent: "education",
          mode: "fixed",
          sources: [phrase("p2.say.offerEducation")],
          meta: { answerKind: "offer", ...(topic ? { topicId: topic } : {}) },
        });
        return done([offer], "offer_education");
      }
      // Anything else: "better today" is her daily feeling; the rest gets the fixed reply.
      const feeling = parseFeeling(text) ?? (english ? parseFeeling(english) : null);
      thread.setStatus(question.id, "answered");
      if (feeling) {
        assistant.feeling(who, { feeling, method: input.method === "voice" ? "voice" : "tap" });
        const word = t(`p2.feeling.${feeling}`, who.lang);
        return done([
          thread.add({
            patientId: who.patientId,
            kind: "answer",
            parentId: question.id,
            lang: who.lang,
            text: t("p2.say.feelingNoted", who.lang, { feeling: word }),
            english: t("p2.say.feelingNoted", "en-IN", { feeling: t(`p2.feeling.${feeling}`, "en-IN") }),
            intent: "other",
            mode: "fixed",
            sources: [phrase("p2.say.feelingNoted")],
            meta: { answerKind: "other" },
          }),
        ]);
      }
      return done([
        thread.add({
          patientId: who.patientId,
          kind: "answer",
          parentId: question.id,
          lang: who.lang,
          ...say("p2.say.other", who.lang),
          intent: "other",
          mode: "fixed",
          sources: [phrase("p2.say.other")],
          meta: { answerKind: "other" },
        }),
      ]);
    },

    /** "Yes, send it": a record question nothing answered goes to her doctor (once). */
    forwardOffered(who: Asker, questionId: string): ThreadMessage[] {
      const question = thread.ofPatient(who.patientId, questionId);
      if (!question || question.kind !== "question")
        throw new ApiError(404, "not_found", "Question not found.", "Reload the conversation.");
      const offered = thread.children(question.id, "answer").some((a) => a.answerKind === "none");
      if (!offered || question.status !== "offered" || thread.children(question.id, "forward").length)
        throw new ApiError(
          409,
          "not_forwardable",
          "This question can't be sent again.",
          "Ask it again if you need to.",
        );
      const ctx = { herMedicines: [] };
      const terms = combine(
        classifyIntent(question.text, ctx),
        question.english ? classifyIntent(question.english, ctx) : null,
      ).terms;
      return forward(who, question, terms, loadRecordData(d, who.patientId));
    },

    /** She has seen her doctor's reply. */
    seen(patientId: string, messageId: string): void {
      const m = thread.ofPatient(patientId, messageId);
      if (!m || m.kind !== "reply")
        throw new ApiError(404, "not_found", "Reply not found.", "Reload the conversation.");
      thread.markSeen(m.id);
    },

    /** Her answer to "How is your knee today?", by voice or a tap. */
    feeling(who: Pick<Asker, "patientId" | "accountId" | "lang">, input: FeelingInput): string {
      return thread.add({
        patientId: who.patientId,
        kind: "feeling",
        byAccount: who.accountId,
        lang: who.lang,
        text: input.feeling,
        status: "noted",
        meta: { method: input.method },
      }).id;
    },
  };
  return assistant;
}

export type Assistant = ReturnType<typeof createAssistant>;
