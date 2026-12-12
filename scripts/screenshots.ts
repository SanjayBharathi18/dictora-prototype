/**
 * The screen inventory (CH-19): every screen of every role as a full-page PNG, for design reviews.
 *
 *   npm run screens                       build, start a zero-key demo server, walk the journey, capture
 *   npm run screens -- --out <dir>        write the PNGs somewhere other than screens/
 *   node scripts/screenshots.ts --base <url> --reset          capture from a running server (resets its data)
 *   node scripts/screenshots.ts --base <url> --no-setup --state <file>   capture again, same data, no journey
 *
 * With no --base it starts `node server/main.ts` on a free port with fresh starting data, using the zero-key
 * settings of playwright.config.ts, and stops it at the end. The journey steps (her record shared with Dr Vikram,
 * a new consultation, the after-surgery step, a question for the doctor, a pharmacy order) fill every role's
 * screens; their ids are saved in `<out>/state.json`. The browser clock is fixed (11:00 IST today, and her
 * demo clock with it), animations and a phone's scrollbars are off, and selects are laid out again once the
 * fonts are in, so two captures of the same data give the same files. Times the server stamps (an order) and
 * the record's access log (it grows with every capture of the doctor's screens) are data, and the edges of
 * rounded boxes can differ by a colour value or two between runs (antialiasing). A screen wider than its
 * viewport is reported (BUG-140).
 */
import { chromium, request, type APIRequestContext, type APIResponse, type Browser } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

type Size = "phone" | "tablet" | "laptop";
type Persona = "guest" | "patient" | "doctor" | "pharmacy";

const VIEWPORTS: Record<Size, { width: number; height: number }> = {
  phone: { width: 390, height: 844 },
  tablet: { width: 1024, height: 768 },
  laptop: { width: 1280, height: 800 },
};

/** Which sizes each persona is designed for (CH-19.R3.2). */
const SIZES: Record<Persona, Size[]> = {
  guest: ["phone", "laptop"],
  patient: ["phone", "laptop"],
  doctor: ["laptop", "tablet"],
  pharmacy: ["laptop", "tablet"],
};

const PATIENT = { phone: "9000000021", id: "p-meenakshi" };
const DOCTOR_ID = "d-vikram";
const ACCESS_KEY = "dictora.record.access"; // src/record/access.ts

/** Cookies of one sign-in, reused by every browser context: the demo limits sign-in codes per number. */
type Session = Awaited<ReturnType<APIRequestContext["storageState"]>>;

interface State {
  accessId: string;
  consultVisitId: string;
  orderVisitId: string;
  patient: Session;
  doctor: Session;
}

interface Screen {
  folder: string;
  name: string;
  persona: Persona;
  path: (s: State) => string;
}

const at = (path: string) => () => path;
const SCREENS: Screen[] = [
  { folder: "start", name: "role-picker", persona: "guest", path: at("/") },
  { folder: "patient", name: "sign-in", persona: "guest", path: at("/me/") },
  { folder: "start", name: "flows-prototype", persona: "guest", path: at("/flows/") },

  { folder: "patient", name: "home", persona: "patient", path: at("/me/#/home") },
  { folder: "patient", name: "record", persona: "patient", path: at("/me/#/record") },
  {
    folder: "patient",
    name: "visit-discharge",
    persona: "patient",
    path: at("/me/#/visit?id=v-meenakshi-discharge"),
  },
  { folder: "patient", name: "visit-gp", persona: "patient", path: at("/me/#/visit?id=v-meenakshi-3") },
  { folder: "patient", name: "talk", persona: "patient", path: at("/me/#/talk") },
  { folder: "patient", name: "cover", persona: "patient", path: at("/me/#/cover") },
  { folder: "patient", name: "nearby", persona: "patient", path: at("/me/#/nearby") },
  { folder: "patient", name: "similar", persona: "patient", path: at("/me/#/similar") },
  { folder: "patient", name: "orders", persona: "patient", path: at("/me/#/orders") },
  { folder: "patient", name: "share", persona: "patient", path: at("/me/#/share") },
  { folder: "patient", name: "family", persona: "patient", path: at("/me/#/family") },
  { folder: "patient", name: "profiles", persona: "patient", path: at("/me/#/profiles") },
  { folder: "patient", name: "upload", persona: "patient", path: at("/me/#/upload") },
  { folder: "patient", name: "record-visit", persona: "patient", path: at("/me/#/record-visit") },
  { folder: "patient", name: "settings", persona: "patient", path: at("/me/#/settings") },

  { folder: "doctor", name: "queue", persona: "doctor", path: at("/doctor/") },
  { folder: "doctor", name: "patients", persona: "doctor", path: at("/patients/") },
  { folder: "doctor", name: "patient", persona: "doctor", path: at(`/patients/#/patient/${PATIENT.id}`) },
  {
    folder: "doctor",
    name: "session-summary",
    persona: "doctor",
    path: at("/patients/#/session/v-meenakshi-discharge?tab=summary"),
  },
  {
    folder: "doctor",
    name: "session-record",
    persona: "doctor",
    path: at("/patients/#/session/v-meenakshi-discharge?tab=record"),
  },
  {
    folder: "doctor",
    name: "session-rx",
    persona: "doctor",
    path: at("/patients/#/session/v-meenakshi-discharge?tab=rx"),
  },
  {
    folder: "doctor",
    name: "consult",
    persona: "doctor",
    path: (s) => `/consult/?visit=${s.consultVisitId}`,
  },
  { folder: "doctor", name: "shared-record", persona: "doctor", path: at("/record/") },
  { folder: "doctor", name: "inbox", persona: "doctor", path: at("/inbox/") },
  { folder: "doctor", name: "nursing", persona: "doctor", path: at("/nursing/") },
  {
    folder: "doctor",
    name: "print-rx",
    persona: "doctor",
    path: at("/print/?visit=v-meenakshi-discharge&doc=rx"),
  },

  { folder: "pharmacy", name: "orders", persona: "pharmacy", path: at("/pharmacy/") },
];

const { values: args } = parseArgs({
  options: {
    base: { type: "string" },
    out: { type: "string", default: "screens" },
    reset: { type: "boolean", default: false },
    "no-setup": { type: "boolean", default: false },
    state: { type: "string" },
  },
});

/** 11:00 IST on today's date in India, as epoch ms. */
function fixedTime(): number {
  const ist = new Date(Date.now() + 5.5 * 3_600_000);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 5, 30);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const addr = probe.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function waitReady(base: string): Promise<void> {
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    try {
      if ((await fetch(`${base}/readyz`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No server at ${base} after 60 s`);
}

async function startServer(): Promise<{ base: string; stop: () => void }> {
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), "dictora-screens-"));
  const child: ChildProcess = spawn(process.execPath, ["server/main.ts"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      DEMO_MODE: "on",
      LLM_MODE: "rules",
      GEMINI_API_KEY: "",
      SPEECH_API_KEY: "",
      STT_PROVIDER: "browser",
      PUBLIC_URL: "",
      RAILWAY_PUBLIC_DOMAIN: "",
      LOG_LEVEL: "warn",
    },
  });
  const base = `http://127.0.0.1:${port}`;
  await waitReady(base);
  return {
    base,
    stop: () => {
      child.kill();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function json<T>(res: APIResponse, what: string): Promise<T> {
  if (!res.ok()) throw new Error(`${what}: ${res.status()} ${await res.text()}`);
  return (await res.json()) as T;
}

async function signInPatient(api: APIRequestContext): Promise<void> {
  const otp = await json<{ demoCode: string }>(
    await api.post("/api/auth/otp", { data: { phone: PATIENT.phone } }),
    "sign-in code",
  );
  await json(
    await api.post("/api/auth/verify", { data: { phone: PATIENT.phone, code: otp.demoCode } }),
    "sign-in",
  );
}

async function signInDoctor(api: APIRequestContext): Promise<void> {
  await json(await api.post("/api/auth/doctor", { data: { doctorId: DOCTOR_ID } }), "doctor sign-in");
}

/** The knee-journey steps that fill each role's screens, through the API (as server/journey.test.ts does). */
async function setUp(base: string, reset: boolean): Promise<State> {
  const her = await request.newContext({ baseURL: base });
  const vikram = await request.newContext({ baseURL: base });
  try {
    if (reset) await json(await her.post("/api/demo/reset", { data: {} }), "reset");
    await signInPatient(her);
    await signInDoctor(vikram);
    const me = `/api/me/patients/${PATIENT.id}`;

    const shared = await json<{ share: { id: string }; code: string }>(
      await her.post(`${me}/shares`, { data: {} }),
      "share",
    );
    const claim = await json<{ accessId: string }>(
      await vikram.post("/api/record-access/claim", { data: { code: shared.code } }),
      "claim",
    );
    await json(
      await her.post(`${me}/shares/${shared.share.id}/decide`, {
        data: { allow: true, method: "voice", transcript: "ஆமா", language: "ta-IN" },
      }),
      "approve",
    );
    const consult = await json<{ visitId: string }>(
      await vikram.post(`/api/record-access/${claim.accessId}/consult`, { data: {} }),
      "consultation",
    );
    await json(await her.post("/api/demo/journey/after-surgery", { data: {} }), "after-surgery step");
    await json(
      await her.post(`${me}/ask`, { data: { text: "Can I take my old pain tablet?", method: "typed" } }),
      "question",
    );
    const nearby = await json<{ visit: { id: string }; pharmacies: { id: string; name: string }[] }>(
      await her.get(`${me}/nearby`),
      "nearby",
    );
    const pharmacy = nearby.pharmacies[0];
    if (!pharmacy) throw new Error("nearby: no pharmacy");
    await json(
      await her.post(`${me}/orders`, {
        data: { visitId: nearby.visit.id, pharmacyId: pharmacy.id, pharmacyName: pharmacy.name },
      }),
      "order",
    );
    return {
      accessId: claim.accessId,
      consultVisitId: consult.visitId,
      orderVisitId: nearby.visit.id,
      patient: await her.storageState(),
      doctor: await vikram.storageState(),
    };
  } finally {
    await her.dispose();
    await vikram.dispose();
  }
}

async function capture(browser: Browser, base: string, state: State, out: string): Promise<string[]> {
  const problems: string[] = [];
  const time = fixedTime();
  for (const persona of Object.keys(SIZES) as Persona[]) {
    const screens = SCREENS.filter((s) => s.persona === persona);
    for (const size of SIZES[persona]) {
      const touch = size === "phone";
      const context = await browser.newContext({
        baseURL: base,
        viewport: VIEWPORTS[size],
        deviceScaleFactor: 1,
        isMobile: touch,
        storageState: persona === "patient" ? state.patient : persona === "doctor" ? state.doctor : undefined,
        hasTouch: touch,
        locale: "en-IN",
        timezoneId: "Asia/Kolkata",
        reducedMotion: "reduce",
      });
      await context.clock.setFixedTime(time);
      if (persona === "doctor") {
        await context.addInitScript({
          content: `sessionStorage.setItem(${JSON.stringify(ACCESS_KEY)}, ${JSON.stringify(state.accessId)});`,
        });
      }
      if (persona === "patient") {
        // Her demo clock at the browser's 11:00, so home does not show the server's real time; home's spoken
        // round already done today, so no microphone opens (home.ts's sessionStorage keys).
        const day = new Date(time + 5.5 * 3_600_000).toISOString().slice(0, 10);
        await context.addInitScript({
          content:
            `sessionStorage.setItem("dictora:me.demoTime", "11:00");` +
            `sessionStorage.setItem(${JSON.stringify(`dictora:me.said.${PATIENT.id}.${day}`)}, "1");`,
        });
      }
      for (const screen of screens) {
        const page = await context.newPage();
        const label = `${screen.folder}/${screen.name}.${size}`;
        page.on("console", (m) => {
          // Signed out, the page's "who am I?" call answers 401 by design.
          const expected = persona === "guest" && m.text().includes("status of 401");
          if (m.type() === "error" && !expected) problems.push(`${label}: console error: ${m.text()}`);
        });
        page.on("pageerror", (e) => problems.push(`${label}: page error: ${e.message}`));
        await page.goto(screen.path(state), { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {
          problems.push(`${label}: network still busy after 10 s`);
        });
        await page.waitForFunction("document.fonts.status === 'loaded'");
        // Chromium does not always re-measure a <select> once the web font arrives: lay them out again.
        await page.evaluate(
          `for (const s of document.querySelectorAll("select")) {
            const display = s.style.display;
            s.style.display = "none";
            void s.offsetHeight;
            s.style.display = display;
          }`,
        );
        // A phone's overlay scrollbars fade in and out; they take no room, so hiding them changes no layout.
        if (touch) await page.addStyleTag({ content: "* { scrollbar-width: none !important; }" });
        await page.waitForTimeout(300);
        const width = await page.evaluate<number>("document.documentElement.scrollWidth");
        if (width > VIEWPORTS[size].width) {
          problems.push(`${label}: wider than the screen (${width} px at ${VIEWPORTS[size].width})`);
        }
        mkdirSync(join(out, screen.folder), { recursive: true });
        await page.screenshot({
          path: join(out, screen.folder, `${screen.name}.${size}.png`),
          fullPage: true,
          animations: "disabled",
          caret: "hide",
        });
        await page.close();
      }
      await context.close();
    }
  }
  return problems;
}

async function main(): Promise<void> {
  const own = args.base ? null : await startServer();
  const base = args.base ?? own?.base ?? "";
  const browser = await chromium.launch();
  try {
    mkdirSync(args.out, { recursive: true });
    let state: State;
    if (args["no-setup"]) {
      if (!args.state) throw new Error("--no-setup needs --state <file> from an earlier capture");
      state = JSON.parse(readFileSync(args.state, "utf8")) as State;
    } else {
      state = await setUp(base, args.reset);
    }
    writeFileSync(join(args.out, "state.json"), JSON.stringify(state, null, 2) + "\n");
    const problems = await capture(browser, base, state, args.out);
    const count = SCREENS.reduce((n, s) => n + SIZES[s.persona].length, 0);
    console.log(`${count} screenshots in ${args.out}/`);
    for (const p of problems) console.log(`  ! ${p}`);
  } finally {
    await browser.close();
    own?.stop();
  }
}

await main();
