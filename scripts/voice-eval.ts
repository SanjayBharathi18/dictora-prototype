/**
 * The voice bench: plays synthetic OPD conversations to a running Dictora server, chunk by chunk
 * as the consult page sends them, and scores what it heard against the script.
 *
 *   /tmp/rtools/venv/bin/python3 -I scripts/voice-eval/generate.py      speak and cut the audio into /tmp/voice-eval
 *   node scripts/voice-eval.ts --base http://127.0.0.1:8151             run every scenario against that server
 *     [--dir /tmp/voice-eval] [--scenario s03-child-father]... [--json out.json] [--doctor d-vikram]
 *     [--timeout 15000] [--verbose]
 *
 * Per scenario it signs in the demo doctor, finds or adds a patient of the scenario's age, sex and language,
 * opens a visit, records consent by tap, then posts the chunks in order (one at a time, like the browser, with
 * the browser's 15 s timeout) and saves each heard turn as a transcript line. A consent scenario's clips go
 * without a visit, as the consent prompt sends them. Scores: scripted turns matched, speaker-role accuracy over
 * matched turns, companion recall and relation label, language, English meaning (token F1, per matched turn
 * and for the whole conversation), roles heard against the script's, latency p50/p95/max, and errors by code.
 * scripts/voice-eval/score.ts says how heard turns are matched to the script.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createClient, errorCode } from "./voice-eval/client.ts";
import {
  addCounts,
  heardTurns,
  rates,
  scoreScenario,
  Truth,
  type ChunkResult,
  type Counts,
  type Link,
} from "./voice-eval/score.ts";

const { values: args } = parseArgs({
  options: {
    base: { type: "string" },
    dir: { type: "string", default: "/tmp/voice-eval" },
    scenario: { type: "string", multiple: true },
    json: { type: "string" },
    doctor: { type: "string" },
    timeout: { type: "string", default: "15000" },
    verbose: { type: "boolean", default: false },
    // Send each chunk when the browser would have finished recording it, as in a live consultation, instead of
    // back to back: the model's per-minute quota then sees a real conversation's pace.
    realtime: { type: "boolean", default: false },
  },
});

type Run = {
  truth: Truth;
  visitId: string | null;
  setupError: string | null;
  results: (ChunkResult & { busy: number; resets: number })[];
  segmentErrors: Record<string, number>;
  counts: Counts;
  links: Link[];
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function loadTruths(dir: string, only: readonly string[]): Truth[] {
  if (!existsSync(dir))
    fail(`No audio in ${dir}. Make it first: /tmp/rtools/venv/bin/python3 -I scripts/voice-eval/generate.py`);
  const ids = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, "truth.json")))
    .map((e) => e.name)
    .filter((id) => !only.length || only.includes(id))
    .sort();
  const missing = only.filter((id) => !ids.includes(id));
  if (missing.length) fail(`No truth.json for ${missing.join(", ")} under ${dir}.`);
  if (!ids.length) fail(`No scenarios under ${dir}.`);
  return ids.map((id) => {
    const file = join(dir, id, "truth.json");
    try {
      return Truth.parse(JSON.parse(readFileSync(file, "utf8")));
    } catch (err) {
      return fail(
        `${file} is not a bench truth file (generate it again): ${err instanceof Error ? err.message : err}`,
      );
    }
  });
}

async function runScenario(client: ReturnType<typeof createClient>, dir: string, truth: Truth): Promise<Run> {
  const run: Run = {
    truth,
    visitId: null,
    setupError: null,
    results: [],
    segmentErrors: {},
    ...scoreScenario(truth, []),
  };
  if (truth.kind === "conversation") {
    try {
      const patientId = await client.patient({
        name: `Voice bench ${truth.id}`,
        age: truth.patient.age,
        sex: truth.patient.sex,
        language: truth.patient.language,
      });
      run.visitId = await client.visitWithConsent(patientId, truth.patient.language);
    } catch (err) {
      run.setupError = err instanceof Error ? err.message : String(err);
      return run;
    }
  }
  const began = Date.now();
  for (const chunk of truth.chunks) {
    if (args.realtime)
      await new Promise((r) => setTimeout(r, Math.max(0, chunk.endMs - (Date.now() - began))));
    const wav = readFileSync(join(dir, truth.id, chunk.file));
    const r = await client.transcribe(wav, chunk.lang, chunk.withVisit ? run.visitId : null);
    const good = r.status === 200;
    const heard = good ? heardTurns(r.json) : { turns: [], given: false };
    run.results.push({
      chunk: chunk.index,
      ms: r.ms,
      status: r.status,
      code: good ? null : errorCode(r),
      turns: heard.turns,
      turnsGiven: heard.given,
      busy: r.busy,
      resets: r.resets,
    });
    if (good && chunk.withVisit && run.visitId && heard.turns.length) {
      const saved = await client.saveSegments(run.visitId, heard.turns);
      if (saved) run.segmentErrors[saved] = (run.segmentErrors[saved] ?? 0) + 1;
    }
  }
  Object.assign(run, scoreScenario(truth, run.results));
  return run;
}

const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const dec = (x: number | null) => (x === null ? "–" : x.toFixed(2));
const errorList = (e: Record<string, number>) =>
  Object.entries(e)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ×${v}`)
    .join(", ");

const COLUMNS: [string, number][] = [
  ["scenario", 24],
  ["ok/sent", 7],
  ["turns", 6],
  ["heard", 5],
  ["role", 5],
  ["unk", 5],
  ["comp", 5],
  ["label", 5],
  ["lang", 5],
  ["F1", 5],
  ["bagF1", 5],
  ["roles", 5],
  ["p50", 6],
  ["p95", 6],
  ["max", 6],
  ["errors", 0],
];

function row(name: string, c: Counts): string {
  const r = rates(c);
  const cells = [
    name,
    `${c.ok}/${c.posted}`,
    `${c.matchedTurns}/${c.truthTurns}`,
    String(c.heard),
    pct(r.roleAccuracy),
    pct(r.unknownShare),
    c.companionTruth ? `${c.companionHeard}/${c.companionTruth}` : "–",
    pct(r.labelMatch),
    pct(r.langAccuracy),
    dec(r.meaningF1),
    dec(r.bagF1),
    `${c.rolesHeard.length}/${c.rolesTruth.length}`,
    String(r.latencyMs.p50),
    String(r.latencyMs.p95),
    String(r.latencyMs.max),
    errorList(c.errors) || "–",
  ];
  return cells.map((v, i) => v.padEnd(COLUMNS[i]![1])).join(" ");
}

function printVerbose(run: Run): void {
  const { truth } = run;
  for (const res of run.results) {
    const chunk = truth.chunks.find((c) => c.index === res.chunk)!;
    const expected = chunk.turns.map((x) => `t${x.index}:${truth.turns[x.index]?.role}`).join(" ");
    console.log(`  ${chunk.file}  ${res.ms} ms  ${res.code ?? "200"}  script: ${expected}`);
    res.turns.forEach((t, i) => {
      const link = run.links.find((l) => l.chunk === res.chunk && l.turn === i);
      const to = link?.truth == null ? "unmatched" : `t${truth.turns[link.truth]!.index}`;
      const label = t.label ? ` (${t.label})` : "";
      console.log(`    ${t.speaker}${label} [${t.lang}] ${JSON.stringify(t.english)} → ${to}`);
    });
  }
}

async function main(): Promise<void> {
  if (!args.base)
    fail("Usage: node scripts/voice-eval.ts --base http://127.0.0.1:PORT [--dir /tmp/voice-eval]");
  const timeoutMs = Number(args.timeout);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) fail("--timeout is in milliseconds, at least 1000.");
  const truths = loadTruths(args.dir, args.scenario ?? []);
  const client = createClient(args.base, { timeoutMs });

  const config = await client.config();
  if (!config) fail(`No Dictora server answers at ${args.base} (GET /api/config).`);
  let doctor: { id: string; name: string } | null = null;
  try {
    doctor = await client.signInDoctor(args.doctor);
  } catch (err) {
    fail(`Sign-in failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  const chunks = truths.reduce((n, t) => n + t.chunks.length, 0);
  const turns = truths.reduce((n, t) => n + t.turns.length, 0);
  console.log(
    `Voice bench · ${args.base} · speech ${String(config["sttProvider"])} · ${String(config["llmMode"])} mode · ` +
      `${doctor ? `signed in as ${doctor.name}` : "no doctor sign-in (demo sign-in is off)"}`,
  );
  console.log(`${truths.length} scenarios · ${chunks} chunks · ${turns} scripted turns · from ${args.dir}\n`);
  console.log(COLUMNS.map(([h, w]) => h.padEnd(w)).join(" "));

  const runs: Run[] = [];
  for (const truth of truths) {
    const run = await runScenario(client, args.dir, truth);
    runs.push(run);
    console.log(row(truth.id, run.counts));
    if (run.setupError) console.log(`  setup failed, nothing sent: ${run.setupError}`);
    const segs = errorList(run.segmentErrors);
    if (segs) console.log(`  transcript lines not saved: ${segs}`);
    const busy = run.results.reduce((n, r) => n + r.busy, 0);
    if (busy) console.log(`  waited out ${busy} × 429 (busy or rate-limited), then sent again`);
    const resets = run.results.reduce((n, r) => n + r.resets, 0);
    if (resets)
      console.log(`  ${resets} chunk post(s) sent again: the server closed the connection before replying`);
    if (args.verbose) printVerbose(run);
  }
  const overall = addCounts(runs.map((r) => r.counts));
  console.log(row("overall", overall));
  console.log(
    "\nturns = scripted turns matched/all · role, lang = right among matched heard turns · unk = heard as unknown · " +
      "comp = companion turns heard as companion · label = their relation right · F1 = English token F1 per matched " +
      "turn · bagF1 = whole conversation · roles = distinct roles heard/scripted · p50/p95/max = ms per chunk",
  );
  if (!overall.ok) {
    const why = errorList(overall.errors) || runs.find((r) => r.setupError)?.setupError || "nothing was sent";
    console.log(`\nNothing was heard: ${why}. Scores need a server with cloud speech set up.`);
  }

  if (args.json) {
    const report = {
      base: args.base,
      at: new Date().toISOString(),
      dir: args.dir,
      server: { sttProvider: config["sttProvider"], llmMode: config["llmMode"] },
      doctor,
      timeoutMs,
      overall: { rates: rates(overall), counts: overall },
      scenarios: runs.map((r) => ({
        id: r.truth.id,
        title: r.truth.title,
        kind: r.truth.kind,
        visitId: r.visitId,
        setupError: r.setupError,
        segmentErrors: r.segmentErrors,
        rates: rates(r.counts),
        counts: r.counts,
        chunks: r.results.map((res) => {
          const chunk = r.truth.chunks.find((c) => c.index === res.chunk)!;
          return {
            file: chunk.file,
            lang: chunk.lang,
            withVisit: chunk.withVisit,
            script: chunk.turns,
            ms: res.ms,
            status: res.status,
            code: res.code,
            busy: res.busy,
            resets: res.resets,
            turnsGiven: res.turnsGiven,
            heard: res.turns.map((t, i) => ({
              ...t,
              ...r.links.find((l) => l.chunk === res.chunk && l.turn === i),
            })),
          };
        }),
      })),
    };
    writeFileSync(args.json, JSON.stringify(report, null, 2) + "\n");
    console.log(`\nWrote ${args.json}`);
  }
}

await main();
