// Builds the Dictora pitch deck as 16:9 HTML (one slide per page).
// Run from the repo root:  node submission/deck/build-deck.mjs
// Then print dictora-deck.html to PDF with Edge headless (1280×720 px pages).
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const lucide = require("lucide");

const APP = "Dictora";
const TAGLINE = "It hears, so you can heal.";
const FOOTER = `${APP} | India Runs on Voice – Scaler × Wispr`;
const EXPECTED_SLIDES = 17;
const C = {
  teal: "#0F766E",
  tealDark: "#115E59",
  tealTint: "#F0FDFA",
  tealMid: "#99D6CF",
  coral: "#F97316",
  coralTint: "#FFF7ED",
  coralText: "#9A3412",
  ink: "#1F2937",
  ink2: "#4B5563",
  ink3: "#6B7280",
  line: "#E5E7EB",
  grid: "#EEF0F3",
  greyTint: "#F9FAFB",
};

// ---- benchmark sources (one place, so every slide quotes the same figure) ----
// Prescription completeness audit: Halder et al., Asian J Pharm Clin Res 2022,
// 490 general-OPD prescriptions, rural hospital, West Bengal (missing = 100 - "mentioned").
const AUDIT = {
  label: "West Bengal audit",
  n: "490",
  duration: "56.9%",
  frequency: "27.4%",
  src: "Asian J Pharm Clin Res 2022, 490 OPD prescriptions, rural West Bengal hospital",
};
// MJAFI 2014: 1,000 OPD prescriptions, tertiary hospital central dispensary
// (22.4% needed prescriber contact; 60.1% no diagnosis; 13.3% illegible).
const MJAFI = "Med J Armed Forces India 2014, 1,000 OPD prescriptions, tertiary hospital";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function icon(name, size = 28, color = C.teal, sw = 2) {
  const node = lucide[name];
  if (!node) throw new Error(`missing icon ${name}`);
  const kids = node
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ")}/>`,
    )
    .join("");
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${kids}</svg>`;
}

// ---- rule checks: <= 5 bullets per slide, <= 12 words per bullet ----
const problems = [];
function wordCount(html) {
  const text = html.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ");
  return text.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}
function bullets(items, slideNo, cls = "") {
  if (items.length > 5) problems.push(`slide ${slideNo}: ${items.length} bullets`);
  for (const b of items) {
    const n = wordCount(b);
    if (n > 12) problems.push(`slide ${slideNo}: ${n} words: ${b.replace(/<[^>]+>/g, "")}`);
  }
  return `<ul class="bullets ${cls}">${items.map((b) => `<li>${b}</li>`).join("")}</ul>`;
}

const bench = (src) => `<div class="src"><span class="tag tag-b">Benchmark</span> ${src}</div>`;
const est = (txt) => `<span class="tag tag-e">Dictora estimate</span>${txt ? ` ${txt}` : ""}`;
const B = `<span class="tag tag-b">Benchmark</span>`;
const P = `<span class="tag tag-p">Planned</span>`;
const A = `<span class="tag tag-e">Dictora assumption</span>`;

const slides = [];
function slide(kicker, title, body, opts = {}) {
  const n = slides.length + 1;
  slides.push(`
<section class="slide ${opts.cls ?? ""}">
  ${kicker ? `<div class="kicker">${String(n).padStart(2, "0")} · ${esc(kicker)}</div>` : ""}
  ${title ? `<h2>${title}</h2>` : ""}
  <div class="body">${typeof body === "function" ? body(n) : body}</div>
  <footer><span>${esc(FOOTER)} | ${n}</span></footer>
</section>`);
}

// ---------------------------------------------------------------- charts
const ARROW = `<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${C.ink3}"/></marker></defs>`;
const svgIcon = (name, x, y, size, color) =>
  `<g transform="translate(${x},${y})">${icon(name, size, color)}</g>`;
function svgPill(x, y, text) {
  const w = text.length * 6.6 + 14;
  return `<rect x="${x}" y="${y}" width="${w}" height="18" rx="4" fill="#fff" stroke="${C.ink3}" stroke-dasharray="3 2"/><text x="${x + w / 2}" y="${y + 13}" text-anchor="middle" class="pill" fill="${C.ink2}">${esc(text)}</text>`;
}

function axisTicks({ x0, y, width, max, step, fmt = (v) => v, label }) {
  let s = `<line x1="${x0}" y1="${y}" x2="${x0 + width}" y2="${y}" stroke="${C.ink3}" stroke-width="1.2"/>`;
  for (let v = 0; v <= max + 1e-9; v += step) {
    const x = x0 + (v / max) * width;
    s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 6}" stroke="${C.ink3}"/>`;
    s += `<text x="${x}" y="${y + 22}" text-anchor="middle" class="ax">${fmt(+v.toFixed(2))}</text>`;
  }
  if (label)
    s += `<text x="${x0 + width / 2}" y="${y + 46}" text-anchor="middle" class="axl">${esc(label)}</text>`;
  return s;
}

function consultBar() {
  const x0 = 110,
    w = 480,
    y = 46,
    h = 70,
    max = 15;
  const segs = [
    ["Listening", 5.5, C.teal, "#fff"],
    ["Examination", 3.5, C.tealMid, C.ink],
    ["Writing notes + Rx", 5.0, C.coral, C.ink],
    ["Explaining dosage", 1.0, C.tealMid, C.ink],
  ];
  const sum = segs.reduce((a, b) => a + b[1], 0);
  if (Math.abs(sum - max) > 1e-9) problems.push(`consult bar: ${sum} != ${max}`);
  let x = x0,
    s = "";
  for (const [name, v, fill, tc] of segs) {
    const sw = (v / max) * w;
    s += `<rect x="${x}" y="${y}" width="${sw}" height="${h}" fill="${fill}" stroke="#fff" stroke-width="1.5"/>`;
    if (sw >= 90) {
      s += `<text x="${x + sw / 2}" y="${y + 30}" text-anchor="middle" class="dl" fill="${tc}">${esc(name)}</text>`;
      s += `<text x="${x + sw / 2}" y="${y + 52}" text-anchor="middle" class="dlb" fill="${tc}">${v.toFixed(1)} min</text>`;
    } else {
      s += `<text x="${x + sw / 2}" y="${y + 41}" text-anchor="middle" class="dlsb" fill="${tc}">${v.toFixed(1)}</text>`;
      s += `<line x1="${x + sw / 2}" y1="${y - 6}" x2="${x + sw / 2}" y2="${y}" stroke="${C.ink3}"/>`;
      s += `<text x="${x + sw}" y="${y - 10}" text-anchor="end" class="dls" fill="${C.ink}">${esc(name)} ${v.toFixed(1)} min</text>`;
    }
    x += sw;
  }
  s += `<text x="${x0 - 12}" y="${y + 33}" text-anchor="end" class="axl">One OPD</text><text x="${x0 - 12}" y="${y + 52}" text-anchor="end" class="axl">consult</text>`;
  s += axisTicks({ x0, y: y + h + 10, width: w, max, step: 1, label: "Minutes (total 15.0 min)" });
  return `<svg viewBox="0 0 620 196" width="620" height="196" role="img" aria-label="Stacked bar of a 15.0 minute consult: listening 5.5 min, examination 3.5 min, writing notes and prescription 5.0 min, explaining dosage 1.0 min">${s}</svg>`;
}

function pharmacyBars() {
  const data = [
    ["Diagnosis missing", 60.1],
    ["Duration missing", parseFloat(AUDIT.duration)],
    ["Frequency missing", parseFloat(AUDIT.frequency)],
    ["Needs a call to the prescriber", 22.4, 1],
    ["Illegible handwriting", 13.3],
  ];
  const x0 = 230,
    w = 320,
    max = 100;
  let s = "";
  for (let v = 0; v <= max; v += 20)
    s += `<line x1="${x0 + (v / max) * w}" y1="0" x2="${x0 + (v / max) * w}" y2="206" stroke="${C.grid}"/>`;
  data.forEach(([k, v, hl], i) => {
    const y = 6 + i * 40,
      bw = (v / max) * w;
    const lines = hl ? ["Needs a call to", "the prescriber"] : [k];
    lines.forEach(
      (ln, j) =>
        (s += `<text x="${x0 - 10}" y="${y + 19 + (j - (lines.length - 1) / 2) * 15}" text-anchor="end" class="dls" fill="${C.ink}">${esc(ln)}</text>`),
    );
    s += `<rect x="${x0}" y="${y}" width="${bw}" height="28" rx="3" fill="${hl ? C.coral : C.teal}"/>`;
    s += `<text x="${x0 + bw + 8}" y="${y + 19}" class="dlsb" fill="${C.ink}">${v}%</text>`;
  });
  s += axisTicks({
    x0,
    y: 208,
    width: w,
    max,
    step: 20,
    fmt: (v) => `${v}%`,
    label: "Share of audited prescriptions",
  });
  return `<svg viewBox="0 0 600 266" width="600" height="266" role="img" aria-label="Diagnosis missing 60.1%, duration missing ${AUDIT.duration}, frequency missing ${AUDIT.frequency}, needs a call to the prescriber 22.4%, illegible handwriting 13.3%">${s}</svg>`;
}

function threeFlows() {
  let s = ARROW;
  // Speak once
  s += `<circle cx="50" cy="200" r="40" fill="${C.coralTint}" stroke="${C.coral}" stroke-width="1.8"/>`;
  s += svgIcon("Mic", 34, 184, 32, C.coralText);
  s += `<text x="50" y="268" text-anchor="middle" class="dlb" fill="${C.ink}">Speak once</text>`;
  s += `<line x1="92" y1="200" x2="136" y2="200" stroke="${C.ink3}" stroke-width="1.8" marker-end="url(#ar)"/>`;
  // Structured record
  s += `<rect x="140" y="140" width="170" height="120" rx="12" fill="${C.tealTint}" stroke="${C.teal}" stroke-width="1.8"/>`;
  s += svgIcon("ClipboardList", 209, 154, 32, C.teal);
  s += `<text x="225" y="212" text-anchor="middle" class="dlb" fill="${C.ink}">Structured</text>`;
  s += `<text x="225" y="232" text-anchor="middle" class="dlb" fill="${C.ink}">record</text>`;
  const outs = [
    ["Flow 1", "Pharmacy-ready Rx", "Dose, frequency, duration", "Cross", null, 20],
    ["Flow 2", "Patient record", "Stored visit history", "Folder", "ABHA link · Planned", 150],
    ["Flow 3", "Claim-ready packet", "Diagnosis + Rx lines", "ReceiptIndianRupee", "Planned", 280],
  ];
  for (const [k, t, sub, ic, pill, y] of outs) {
    const planned = k === "Flow 3";
    s += `<line x1="312" y1="200" x2="366" y2="${y + 50}" stroke="${C.ink3}" stroke-width="1.8" ${planned ? 'stroke-dasharray="5 4"' : ""} marker-end="url(#ar)"/>`;
    s += `<rect x="370" y="${y}" width="226" height="100" rx="12" fill="#fff" stroke="${planned ? C.ink3 : C.teal}" stroke-width="1.6" ${planned ? 'stroke-dasharray="6 4"' : ""}/>`;
    s += svgIcon(ic, 382, y + 16, 26, planned ? C.ink3 : C.teal);
    s += `<text x="418" y="${y + 22}" class="kick" fill="${C.teal}">${k.toUpperCase()}</text>`;
    s += `<text x="418" y="${y + 42}" class="dlm" fill="${C.ink}">${esc(t)}</text>`;
    s += `<text x="418" y="${y + 61}" class="dlxs" fill="${C.ink2}">${esc(sub)}</text>`;
    if (pill) s += svgPill(418, y + 70, pill);
  }
  return `<svg viewBox="0 0 600 400" width="600" height="400" role="img" aria-label="Speak once into a structured record that flows to a pharmacy-ready prescription, a patient record (ABHA link planned) and a claim-ready packet (planned)">${s}</svg>`;
}

function swimlanes() {
  const x0 = 80,
    w = 540,
    max = 15,
    h = 60;
  const px = (v) => (v / max) * w;
  // [label, minutes, writing?, Dictora step?]
  const lanes = [
    [
      "Before",
      30,
      [
        ["Listen", 5.5],
        ["Examine", 3.5],
        ["Write history", 3.0, 1],
        ["Write Rx", 2.0, 1],
        ["Explain dosage", 1.0],
      ],
      "15.0 min",
    ],
    [
      "After",
      124,
      [
        ["Listen", 5.5],
        ["Examine", 3.5],
        ["Speak Rx", 1.0, 0, 1],
        ["Review + confirm", 1.0, 0, 1],
        ["Read-back + questions", 1.0, 0, 1],
      ],
      "12.0 min",
    ],
  ];
  let s = "";
  for (let v = 0; v <= max; v += 1)
    s += `<line x1="${x0 + px(v)}" y1="18" x2="${x0 + px(v)}" y2="248" stroke="${C.grid}"/>`;
  for (const [name, y, blocks, total] of lanes) {
    s += `<text x="${x0 - 12}" y="${y + 35}" text-anchor="end" class="axl">${name}</text>`;
    const sum = blocks.reduce((a, b) => a + b[1], 0);
    if (Math.abs(sum - parseFloat(total)) > 1e-9) problems.push(`swimlane ${name}: ${sum} != ${total}`);
    const small = [];
    let t = 0;
    for (const [label, min, writing, dictora] of blocks) {
      const fill = writing ? C.coral : dictora ? C.tealMid : C.teal;
      const tc = fill === C.teal ? "#fff" : C.ink;
      const bx = x0 + px(t),
        bw = px(min);
      s += `<rect x="${bx + 1}" y="${y}" width="${bw - 2}" height="${h}" rx="4" fill="${fill}"/>`;
      if (bw >= 70) {
        s += `<text x="${bx + bw / 2}" y="${y + 25}" text-anchor="middle" class="dls" fill="${tc}">${esc(label)}</text>`;
        s += `<text x="${bx + bw / 2}" y="${y + 45}" text-anchor="middle" class="dlsb" fill="${tc}">${min.toFixed(1)} min</text>`;
      } else {
        s += `<text x="${bx + bw / 2}" y="${y + 35}" text-anchor="middle" class="dlsb" fill="${tc}">${min.toFixed(1)}</text>`;
        small.push([label, min, bx + bw / 2, bx + bw]);
      }
      t += min;
    }
    small.forEach(([label, min, cx, right], k) => {
      const txt = `${label} ${min.toFixed(1)} min`;
      if (y < 100) {
        // Before lane: label above the block, right-aligned
        s += `<line x1="${cx}" y1="${y - 6}" x2="${cx}" y2="${y}" stroke="${C.ink3}"/>`;
        s += `<text x="${right}" y="${y - 10}" text-anchor="end" class="dls" fill="${C.ink}">${esc(txt)}</text>`;
      } else {
        // After lane: staircase callouts below, last block nearest
        const row = small.length - 1 - k;
        const ry = y + h + 14 + row * 17;
        s += `<line x1="${cx}" y1="${y + h}" x2="${cx}" y2="${ry}" stroke="${C.ink3}"/>`;
        s += `<text x="${cx + 6}" y="${ry + 4}" class="dls" fill="${C.ink}">${esc(txt)}</text>`;
      }
    });
    s += `<text x="${x0 + w + 10}" y="${y + 36}" class="dlb" fill="${C.ink}">${total}</text>`;
  }
  const sx = x0 + px(12),
    sw = px(3);
  s += `<rect x="${sx + 1}" y="124" width="${sw - 2}" height="${h}" rx="4" fill="${C.coralTint}" stroke="${C.coral}" stroke-dasharray="4 3"/>`;
  s += `<text x="${sx + sw / 2}" y="150" text-anchor="middle" class="dlsb" fill="${C.coralText}">3.0 min</text>`;
  s += `<text x="${sx + sw / 2}" y="167" text-anchor="middle" class="dls" fill="${C.coralText}">saved</text>`;
  s += axisTicks({ x0, y: 248, width: w, max, step: 1, label: "Minutes per patient" });
  return `<svg viewBox="0 0 710 304" width="690" height="295" role="img" aria-label="Before: 15.0 minutes in five steps, including 5.0 minutes of writing. After: 12.0 minutes in five steps. 3.0 minutes saved.">${s}</svg>`;
}

function visitTimeline() {
  const visits = [
    [
      "12 Aug 2026",
      "Dr A. Rao",
      "Acute pharyngitis",
      ["Azithromycin 500 mg, once daily, 3 days", "Paracetamol 650 mg, SOS"],
      "10:42",
    ],
    ["03 Oct 2026", "Dr A. Rao", "Type 2 diabetes, new", ["Metformin 500 mg, twice daily, 30 days"], "11:15"],
    [
      "28 Nov 2026",
      "Dr S. Iyer",
      "Type 2 diabetes, review",
      ["Metformin 500 mg, twice daily, 90 days", "HbA1c test in 3 months"],
      "09:58",
    ],
  ];
  const cards = visits
    .map(
      ([date, doc, dx, rx, time]) => `<div class="visit">
        <div class="vd">${date}</div>
        <dl>
          <dt>Doctor</dt><dd>${doc}</dd>
          <dt>Diagnosis</dt><dd>${dx}</dd>
          <dt>Rx lines</dt><dd>${rx.join("<br>")}</dd>
        </dl>
        <div class="stamps"><span class="stamp">${icon("ShieldCheck", 14, C.tealDark)} Confirmed ${time}</span><span class="stamp">${icon("Check", 14, C.tealDark)} Consent</span></div>
      </div>`,
    )
    .join("");
  const dots = visits.map(([d]) => `<div class="tick"><span></span>${d}</div>`).join("");
  return `<div class="chart-title">Patient timeline: one patient, three visits <span class="tag tag-p">Illustrative</span></div>
    <div class="visits">${cards}</div>
    <div class="date-axis">${dots}</div>
    <div class="axl-html">Visit date</div>`;
}

function funnel() {
  const rows = [
    ["TAM", "~13.9 lakh registered allopathic doctors", "Benchmark", 540],
    ["SAM", "High-volume OPD doctors (to validate)", "Dictora estimate", 470],
    ["SOM", "Month 18: 500 doctors, 20 hospitals", "Dictora estimate", 400],
  ];
  let s = "";
  rows.forEach(([k, txt, tag, w], i) => {
    const y = 10 + i * 112,
      cx = 280,
      top = w,
      bottom = rows[i + 1]?.[3] ?? 330;
    const fill = i === 0 ? C.teal : i === 1 ? C.tealMid : C.coral;
    const tc = i === 0 ? "#fff" : C.ink;
    s += `<polygon points="${cx - top / 2},${y} ${cx + top / 2},${y} ${cx + bottom / 2},${y + 100} ${cx - bottom / 2},${y + 100}" fill="${fill}"/>`;
    s += `<text x="${cx}" y="${y + 32}" text-anchor="middle" class="dlb" fill="${tc}">${k}</text>`;
    s += `<text x="${cx}" y="${y + 58}" text-anchor="middle" class="dl" fill="${tc}">${esc(txt)}</text>`;
    s += `<text x="${cx}" y="${y + 80}" text-anchor="middle" class="dls" fill="${tc}">${tag}</text>`;
  });
  return `<svg viewBox="0 0 560 350" width="480" height="300" role="img" aria-label="Funnel: TAM 13.9 lakh doctors; SAM high-volume OPD doctors; SOM 500 doctors and 20 hospitals by month 18">${s}</svg>`;
}

function architecture() {
  const chain = [
    ["Mic", "Doctor and patient speak", "Mic"],
    ["Speech-to-text", "Indian-language cloud STT + translation · Wispr Flow · Web Speech", "MessageSquare"],
    ["LLM", "Q&A, vitals, diagnosis, Rx · rules fallback", "Cpu"],
    ["Doctor review", "Read-back, flags, Confirm", "CheckCircle"],
  ];
  const bw = 360,
    bh = 56,
    gap = 24,
    x = 0;
  let s = ARROW;
  chain.forEach(([t, sub, ic], i) => {
    const y = 4 + i * (bh + gap);
    const hl = i === 3;
    s += `<rect x="${x + 1}" y="${y}" width="${bw}" height="${bh}" rx="10" fill="${hl ? C.coralTint : C.tealTint}" stroke="${hl ? C.coral : C.teal}" stroke-width="1.6"/>`;
    s += svgIcon(ic, x + 14, y + 15, 26, hl ? C.coralText : C.teal);
    s += `<text x="${x + 52}" y="${y + 24}" class="dlb" fill="${C.ink}">${esc(t)}</text>`;
    s += `<text x="${x + 52}" y="${y + 43}" class="dlxs" fill="${C.ink2}">${esc(sub)}</text>`;
    if (i < 3)
      s += `<line x1="${x + bw / 2}" y1="${y + bh}" x2="${x + bw / 2}" y2="${y + bh + gap - 2}" stroke="${C.ink3}" stroke-width="1.6" marker-end="url(#ar)"/>`;
  });
  const yOut = 4 + 4 * (bh + gap);
  const outs = [
    ["Rx PDF", "Typed A5 prescription", "Printer", 1],
    ["TTS read-back", "Patient's language", "Volume2", 201],
    ["Patient record", "Stored visit history", "Folder", 401],
  ];
  for (const [t, sub, ic, ox] of outs) {
    const ow = 190;
    s += `<rect x="${ox}" y="${yOut}" width="${ow}" height="${bh}" rx="10" fill="#fff" stroke="${C.teal}" stroke-width="1.6"/>`;
    s += svgIcon(ic, ox + 10, yOut + 16, 24, C.teal);
    s += `<text x="${ox + 42}" y="${yOut + 24}" class="dlm" fill="${C.ink}">${esc(t)}</text>`;
    s += `<text x="${ox + 42}" y="${yOut + 43}" class="dlxs" fill="${C.ink2}">${esc(sub)}</text>`;
    s += `<line x1="${x + bw / 2}" y1="${yOut - gap + 2}" x2="${ox + ow / 2}" y2="${yOut - 2}" stroke="${C.ink3}" stroke-width="1.6" marker-end="url(#ar)"/>`;
  }
  const yP = yOut + bh + 26;
  const planned = [
    ["ABHA record", 201],
    ["Claim packet (NHCX)", 401],
  ];
  for (const [t, ox] of planned) {
    s += `<rect x="${ox}" y="${yP}" width="190" height="52" rx="10" fill="${C.greyTint}" stroke="${C.ink3}" stroke-dasharray="5 4" stroke-width="1.4"/>`;
    s += `<text x="${ox + 95}" y="${yP + 22}" text-anchor="middle" class="dlm" fill="${C.ink}">${esc(t)}</text>`;
    s += `<text x="${ox + 95}" y="${yP + 41}" text-anchor="middle" class="dlxs" fill="${C.ink2}">Planned</text>`;
    s += `<line x1="496" y1="${yOut + bh + 2}" x2="${ox + 95}" y2="${yP - 3}" stroke="${C.ink3}" stroke-dasharray="4 3" stroke-width="1.4" marker-end="url(#ar)"/>`;
  }
  return `<svg viewBox="0 0 600 ${yP + 56}" width="600" height="${yP + 56}" role="img" aria-label="Architecture: mic, speech-to-text, LLM, doctor review, then Rx PDF, TTS read-back and patient record; ABHA record and NHCX claim packet planned">${s}</svg>`;
}

function rings() {
  const cx = 230,
    cy = 212;
  const r = [
    [200, C.tealTint, C.teal],
    [128, "#CCEDE8", C.teal],
    [66, C.coral, C.coral],
  ];
  let s = "";
  r.forEach(
    ([rad, fill, stroke]) =>
      (s += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`),
  );
  s += `<text x="${cx}" y="${cy - 4}" text-anchor="middle" class="dlb" fill="${C.ink}">1 doctor</text><text x="${cx}" y="${cy + 18}" text-anchor="middle" class="dls" fill="${C.ink}">Champion</text>`;
  s += `<text x="${cx}" y="${cy - 92}" text-anchor="middle" class="dlb" fill="${C.ink}">1 department</text><text x="${cx}" y="${cy - 72}" text-anchor="middle" class="dls" fill="${C.ink2}">Colleagues adopt</text>`;
  s += `<text x="${cx}" y="${cy - 172}" text-anchor="middle" class="dlb" fill="${C.ink}">Whole hospital</text><text x="${cx}" y="${cy - 153}" text-anchor="middle" class="dlb" fill="${C.ink}">+ pharmacy</text><text x="${cx}" y="${cy - 135}" text-anchor="middle" class="dls" fill="${C.ink2}">Hospital-wide licence</text>`;
  return `<svg viewBox="0 0 460 420" width="440" height="402" role="img" aria-label="Land and expand: 1 doctor, then 1 department, then the whole hospital and its pharmacy">${s}</svg>`;
}

function channelBars() {
  const data = [
    ["Direct demos", 40],
    ["Referrals", 30],
    ["Medical colleges", 20],
    ["Govt pilots", 10],
  ];
  const x0 = 140,
    w = 360,
    max = 50;
  let s = "";
  for (let v = 0; v <= max; v += 10)
    s += `<line x1="${x0 + (v / max) * w}" y1="0" x2="${x0 + (v / max) * w}" y2="150" stroke="${C.grid}"/>`;
  data.forEach(([k, v], i) => {
    const y = 6 + i * 36,
      bw = (v / max) * w;
    s += `<text x="${x0 - 10}" y="${y + 19}" text-anchor="end" class="dls" fill="${C.ink}">${k}</text>`;
    s += `<rect x="${x0}" y="${y}" width="${bw}" height="26" rx="3" fill="${i === 0 ? C.coral : C.teal}"/>`;
    s += `<text x="${x0 + bw + 8}" y="${y + 19}" class="dlsb" fill="${C.ink}">${v}%</text>`;
  });
  s += axisTicks({
    x0,
    y: 152,
    width: w,
    max,
    step: 10,
    fmt: (v) => `${v}%`,
    label: "Share of Year-1 doctors",
  });
  return `<svg viewBox="0 0 540 212" width="540" height="212" role="img" aria-label="Target share of Year-1 doctors: direct demos 40%, referrals 30%, medical colleges 20%, government pilots 10%">${s}</svg>`;
}

function gantt() {
  const x0 = 145,
    w = 505,
    max = 36;
  const rows = [
    ["Phase 1", 0, 6, "3 pilots · hi, kn, ta"],
    ["Phase 2", 6, 18, "20 hospitals · 500 doctors · pharmacy"],
    ["Phase 3", 18, 36, "States · 10 languages · ABHA · claims"],
  ];
  let s = "";
  for (let m = 0; m <= max; m += 6)
    s += `<line x1="${x0 + (m / max) * w}" y1="0" x2="${x0 + (m / max) * w}" y2="108" stroke="${C.grid}"/>`;
  rows.forEach(([k, a, b, label], i) => {
    const y = 6 + i * 34,
      bx = x0 + (a / max) * w,
      bw = ((b - a) / max) * w;
    s += `<text x="${x0 - 10}" y="${y + 18}" text-anchor="end" class="dls" fill="${C.ink}">${k} (${a}–${b} mo)</text>`;
    s += `<rect x="${bx}" y="${y}" width="${bw}" height="26" rx="4" fill="${i === 0 ? C.coral : i === 1 ? C.tealMid : C.teal}"/>`;
    const inside = bw > 150;
    s += `<text x="${inside ? bx + 8 : bx + bw + 6}" y="${y + 18}" class="dlxs" fill="${i === 2 ? "#fff" : C.ink}">${esc(label)}</text>`;
  });
  s += axisTicks({ x0, y: 110, width: w, max, step: 6, fmt: (v) => `M${v}`, label: "Months from launch" });
  return `<svg viewBox="0 0 680 170" width="680" height="170" role="img" aria-label="Roadmap: phase 1 months 0 to 6, phase 2 months 6 to 18, phase 3 months 18 to 36">${s}</svg>`;
}

function lineChart() {
  const pts = [
    [0, 0],
    [6, 30],
    [12, 200],
    [18, 500],
    [36, 5000],
  ];
  const x0 = 70,
    y0 = 196,
    w = 580,
    h = 170,
    xm = 36,
    ym = 5000;
  const X = (m) => x0 + (m / xm) * w,
    Y = (v) => y0 - (v / ym) * h;
  let s = "";
  for (let v = 0; v <= ym; v += 1000) {
    s += `<line x1="${x0}" y1="${Y(v)}" x2="${x0 + w}" y2="${Y(v)}" stroke="${C.grid}"/>`;
    s += `<text x="${x0 - 8}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v.toLocaleString("en-IN")}</text>`;
  }
  s += `<polyline points="${pts.map(([m, v]) => `${X(m)},${Y(v)}`).join(" ")}" fill="none" stroke="${C.teal}" stroke-width="3"/>`;
  for (const [m, v] of pts.slice(1)) {
    s += `<circle cx="${X(m)}" cy="${Y(v)}" r="5" fill="${C.coral}"/>`;
    s += `<text x="${X(m) - 8}" y="${Y(v) - 10}" text-anchor="end" class="dlsb" fill="${C.ink}">M${m}: ${v.toLocaleString("en-IN")}</text>`;
  }
  s += axisTicks({ x0, y: y0, width: w, max: xm, step: 6, fmt: (v) => `M${v}`, label: "Month" });
  s += `<text transform="translate(16 ${y0 - h / 2}) rotate(-90)" text-anchor="middle" class="axl">Doctors onboarded</text>`;
  return `<svg viewBox="0 0 680 256" width="680" height="256" role="img" aria-label="Doctors onboarded target: month 6 30, month 12 200, month 18 500, month 36 5,000">${s}</svg>`;
}

// ---------------------------------------------------------------- slides
// 1 Title
slide(
  null,
  null,
  (n) => `<div class="title-wrap">
     <div class="icons-row">${["Mic", "Stethoscope", "FileText", "Cross", "Clock", "ShieldCheck", "Folder"].map((ic) => icon(ic, 40, C.teal, 1.8)).join("")}</div>
     <h1>${APP}<span class="colon">:</span><br><span class="tl">${TAGLINE}</span></h1>
     ${bullets(
       [
         "A voice scribe that makes every OPD consult pharmacy-ready and traceable",
         "Works in any Indian language",
       ],
       n,
       "subtitle",
     )}
     <div class="rule"></div>
     <p class="meta">Track: Healthcare &nbsp;|&nbsp; Team: <b>Hala Madrid</b> — Dhanush, Sanjay Bharathi, Vishnu Muthu</p>
   </div>`,
  { cls: "title" },
);

// 2 Problem: break point at the pharmacy
slide(
  "The Problem: Doctor to Pharmacy",
  "The handoff breaks at the pharmacy counter",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          `Duration missing on ${AUDIT.duration} of ${AUDIT.n} rural OPD prescriptions ${B}`,
          `22.4% of 1,000 OPD prescriptions forced a call to the prescriber ${B}`,
          "Complete records: every Rx stored in patient history; paper slips get lost",
          `Convenience: doctor-authorised repeats and refills without a visit; telemedicine-ready ${P}`,
          `Public health: monitor antibiotic use, controlled drugs and shortages ${P}`,
        ],
        n,
        "compact",
      )}
    </div>
    <div class="col-r">
      <div class="chart-title">What reaches the pharmacy counter today (share of prescriptions)</div>
      ${pharmacyBars()}
      ${bench(`${AUDIT.src}: duration, frequency`)}
      ${bench(`${MJAFI}: prescriber contact, diagnosis, legibility`)}
      <p class="caption">Single-site Indian studies; indicative, not national rates.</p>
    </div>
  </div>`,
);

// 3 Problem: doctor time
slide(
  "The Problem: Doctor Time",
  "The consult is spoken; the record is a paper slip",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          `A typical OPD consult runs about 15 minutes ${A}`,
          `Writing notes and Rx takes about 5 of those minutes ${A}`,
          "Patients speak Kannada, Tamil or Hinglish; notes are English",
          "About 42 errors per 100 handwritten prescriptions",
          "The slip is the only record, and it leaves with the patient",
        ],
        n,
        "compact",
      )}
      <div class="src"><span class="tag tag-e">Dictora assumption</span> Specialist and private OPDs; to validate in pilot</div>
      ${bench("Mean consult 12.8 min at a North Indian government tertiary teaching hospital (Int J Community Med Public Health, 2026)")}
      ${bench("Rx errors: J Gen Intern Med 2010, US office practices")}
    </div>
    <div class="col-r">
      <div class="chart-title">Where a 15-minute OPD consult goes <span class="tag tag-p">Illustrative</span></div>
      ${consultBar()}
      <p class="note">Writing notes + Rx: <b>5.0 of 15.0 minutes</b> (one third of the consult)</p>
      <p class="caption">Consult length varies by setting; Indian studies report about 2 to 13 minutes.</p>
    </div>
  </div>`,
);

// 4 Solution
slide(
  "The Solution",
  "Speak once. The record flows three ways.",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          "Doctor and patient just talk; Dictora listens and structures the note",
          "Flow 1: pharmacy-ready Rx, typed, with dose, frequency and duration",
          `Flow 2: patient record linked to ABHA ${P}`,
          `Flow 3: claim-ready packet with diagnosis and Rx lines ${P}`,
          "The doctor confirms every note; AI never diagnoses or prescribes",
        ],
        n,
      )}
    </div>
    <div class="col-r center">${threeFlows()}</div>
  </div>`,
);

// 5 How it works
slide("How It Works", "One consultation, five voice commands", (n) => {
  const rows = [
    ["“Next patient”", "Loads the token card"],
    ["“Start history”", "Captures the Q&amp;A in any language"],
    ["“BP 140 by 90…”", "Fills the vitals and reads them back"],
    ["“Paracetamol 650, twice daily, 5 days”", "Adds a prescription row"],
    ["“Confirm”", "Saves the record, prints the Rx, speaks the dosage"],
  ];
  rows.forEach(([a, b]) => {
    const w = wordCount(a) + wordCount(b);
    if (w > 12) problems.push(`slide ${n}: ${w} words in timeline row`);
  });
  return `<ol class="timeline">${rows
    .map(
      ([cmd, res], i) =>
        `<li><span class="dot">${i + 1}</span><span class="bubble">${icon("MessageSquare", 22, C.coralText)}${cmd}</span><span class="to">→</span><span class="res">${res}</span></li>`,
    )
    .join("")}</ol>
    <div class="after5">
      <span class="lbl">After step 5:</span>
      <span class="otag">${icon("Cross", 18)} Rx to pharmacy</span>
      <span class="otag">${icon("Folder", 18)} Record to patient history</span>
      <span class="otag planned">${icon("ReceiptIndianRupee", 18, C.ink3)} Packet to payer ${P}</span>
    </div>`;
});

// 6 Why voice
slide(
  "Why Voice Comes First",
  "The consultation is already spoken",
  (n) => `
  <div class="cols">
    <div class="col-l narrow">
      ${bullets(
        [
          "The consultation is already spoken",
          "Doctor's hands are busy examining; typing is slower than writing",
          "Many patients can't read English or their own script",
          "Doctors won't type, so voice is the only way records get made",
        ],
        n,
      )}
    </div>
    <div class="col-r wide">
      <table class="tbl why">
        <thead><tr><th></th><th>Today (handwritten)</th><th class="hl">Dictora (voice)</th></tr></thead>
        <tbody>
          <tr><th>Time</th><td>~5 min writing per patient</td><td class="hl">~2 min speak and confirm ${est("")}</td></tr>
          <tr><th>Language</th><td>Doctor translates in their head</td><td class="hl">Any Indian language, original kept</td></tr>
          <tr><th>Legibility</th><td>Often hard to read</td><td class="hl">Typed, always legible</td></tr>
          <tr><th>Patient understanding</th><td>A slip they can't read</td><td class="hl">Dosage spoken in their language</td></tr>
          <tr><th>Record</th><td>Slip leaves with the patient</td><td class="hl">Stored in the patient's history</td></tr>
          <tr><th>Eye contact</th><td>Eyes on the pad</td><td class="hl">Eyes on the patient</td></tr>
        </tbody>
      </table>
    </div>
  </div>`,
);

// 7 Before vs after
slide(
  "Doctor Workflow: Time Saved",
  "Before vs after: two writing steps disappear",
  (n) => `
  <div class="cols">
    <div class="col-l narrow">
      ${bullets(
        [
          "Today: listen → examine → write history → write Rx → explain dosage",
          "With Dictora: listen → examine → speak Rx → review and confirm",
          "5 minutes of writing become 2 minutes of speaking and confirming",
          "Dosage read back in patient's language; doctor only answers questions",
        ],
        n,
      )}
    </div>
    <div class="col-r wide">
      <div class="chart-title">Time per patient, before and after (minutes)</div>
      ${swimlanes()}
      <p class="note big"><b>3 min saved per patient</b> (15 min → 12 min) ${est("")}</p>
      <p class="note big">24 patients in a 6-hour OPD × 3 min = <b>72 min saved per day</b> ${est("")}</p>
    </div>
  </div>`,
);

// 8 Traceability
slide(
  "Traceability",
  "Every prescription has a who, what, when and why",
  (n) => `
  <div class="cols">
    <div class="col-l narrow">
      ${bullets(
        [
          "Each record shows who prescribed what, when, for which diagnosis",
          "Audit trail: every note carries the doctor's Confirm timestamp",
          "Longitudinal history: past visits and prescriptions in one place",
          "Consent logged for every consult; no audio stored",
          `Diagnosis is missing on 60.1% of audited paper prescriptions ${B}`,
        ],
        n,
        "compact",
      )}
      ${bench(MJAFI)}
    </div>
    <div class="col-r wide">${visitTimeline()}</div>
  </div>`,
);

// 9 KPI cards
slide("Impact at a Glance", "What Dictora should move", () => {
  const cards = [
    [
      "−80%",
      "Pharmacist callbacks",
      `22.4% of 1,000 OPD prescriptions needed prescriber contact (${"Med J Armed Forces India 2014"})`,
      "About 22 → 4 per 100 Rx; strength and schedule are mandatory fields",
    ],
    [
      "100%",
      "Complete prescriptions",
      `Duration missing in ${AUDIT.duration}, frequency in ${AUDIT.frequency} of ${AUDIT.n} OPD prescriptions (${AUDIT.label}, 2022)`,
      "Dose, frequency and duration required before Confirm",
    ],
    [
      "−80%",
      "Prescription errors",
      "E-prescribing cut errors 42.5 → 6.6 per 100 Rx, −84% (J Gen Intern Med 2010, US)",
      "Typed Rx, drug dictionary, spoken read-back",
    ],
    [
      "90%",
      `Claim-ready consults ${P}`,
      "8% of 3.26 crore health claims repudiated in FY25 (IRDAI Annual Report 2024-25)",
      "Pilot target; diagnosis and Rx lines captured at source",
    ],
    [
      "1",
      "Stored record per consult",
      "Over 104 crore records across over 93 crore ABHA accounts, ~1.1 each (PIB, July 2026)",
      "Every confirmed consult adds a record",
    ],
    [
      "3 min",
      "Saved per patient · supporting metric",
      "AI scribes saved Kaiser Permanente doctors ~1 hr/day (AMA)",
      "15 → 12 min; 24 patients × 3 min = 72 min a day",
    ],
  ];
  return `<div class="kpis">${cards
    .map(
      (
        [num, label, b, d],
        i,
      ) => `<div class="kpi ${i === 5 ? "minor" : ""}"><div class="kn ${i === 5 ? "g" : i % 2 ? "t" : "c"}">${num}</div><div class="kl">${label}</div>
      <div class="kb"><span class="tag tag-b">Benchmark</span> ${b}</div>
      <div class="kd"><span class="tag tag-e">Dictora estimate</span> ${d}</div></div>`,
    )
    .join("")}</div>
    <p class="caption">Benchmarks from published studies and official reports; Dictora figures are estimates to validate in pilot.</p>`;
});

// 10 Estimation
slide(
  "How We Estimated the Numbers",
  "Every estimate starts from a baseline and a benchmark",
  (n) => `
  <table class="tbl est">
    <thead><tr><th>Metric</th><th>Baseline assumption</th><th>Benchmark</th><th class="hl">Dictora estimate</th></tr></thead>
    <tbody>
      <tr><th>Pharmacist callbacks</th><td>~22 per 100 Rx</td><td>22.4% needed prescriber contact (1,000 OPD Rx)</td><td class="hl"><b>~4 per 100 (−80%)</b></td></tr>
      <tr><th>Rx completeness</th><td>Duration missing in ~57%</td><td>${AUDIT.label}, ${AUDIT.n} OPD Rx (2022)</td><td class="hl"><b>100% (mandatory fields)</b></td></tr>
      <tr><th>Rx error rate</th><td>~40 per 100 Rx</td><td>42.5 → 6.6 per 100 Rx (e-prescribing, US)</td><td class="hl"><b>~8 per 100 (−80%)</b></td></tr>
      <tr><th>Claim-ready consults</th><td>~0% (paper slip)</td><td>8% of health claims repudiated, FY25 (IRDAI)</td><td class="hl"><b>90%</b> (pilot target) ${P}</td></tr>
      <tr><th>Records per patient</th><td>Slip leaves with patient</td><td>~1.1 records per ABHA account (PIB)</td><td class="hl"><b>1 per confirmed consult</b></td></tr>
      <tr><th>Writing time</th><td>5 min of a 15-min consult</td><td>Kaiser Permanente: ~1 hr/day saved</td><td class="hl"><b>2 min (−60%)</b></td></tr>
    </tbody>
  </table>
  ${bullets(
    [
      "Callback and completeness baselines come from single-site Indian studies",
      "Rx estimates set below benchmarks; time estimate to validate in pilot",
      "Pilot validates each metric against a 2-week baseline",
    ],
    n,
    "tight",
  )}`,
);

// 11 Who benefits
slide(
  "Who Benefits and Who Pays",
  "One record, four customers",
  () => `
  <div class="cols">
    <div class="col-l wide2">
      <table class="tbl who">
        <thead><tr><th>Who</th><th>What they get</th><th class="hl">Who pays</th></tr></thead>
        <tbody>
          <tr><th>${icon("Stethoscope", 18)} Doctors</th><td>3 min saved per patient</td><td class="hl">Pro subscription</td></tr>
          <tr><th>${icon("Cross", 18)} Pharmacies</th><td>Legible, complete Rx; fewer callbacks</td><td class="hl">Free to receive</td></tr>
          <tr><th>${icon("ShieldCheck", 18)} Insurers and TPAs</th><td>Coded, traceable OPD records ${P}</td><td class="hl">Per-packet fee</td></tr>
          <tr><th>${icon("Building2", 18)} Corporate OPD plans</th><td>Verified consult and Rx trail ${P}</td><td class="hl">Per-member fee</td></tr>
          <tr><th>${icon("User", 18)} Patients</th><td>Dosage in their language, history kept</td><td class="hl">Always free</td></tr>
        </tbody>
      </table>
      ${bench("Doctors: Health Ministry reply, Rajya Sabha, Dec 2025")}
      ${bench("Only about 2% of outpatient spending is insured (Praxis Global Alliance–NATHEALTH, Apr 2026)")}
      ${bench("Medicines are 60.3% of outpatient out-of-pocket spend (JAMA Netw Open 2022)")}
      ${bench("AIIMS Delhi annual report 2024-25: 48.4 lakh OPD visits")}
    </div>
    <div class="col-r center">
      <div class="chart-title">Market: TAM → SAM → SOM</div>
      ${funnel()}
    </div>
  </div>`,
);

// 12 Tech stack
slide(
  "What It Depends On",
  "A simple stack with a fallback at every step",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          "Conversation: Indian-language cloud speech-to-text + translation (live)",
          "Doctor dictation: in-app mic or Wispr Flow; Web Speech fallback",
          "Gemini structures transcripts into strict JSON: conversation, vitals, diagnosis, Rx",
          "Drug dictionary: ~80 Indian generics and brands today; 200+ planned",
          `${P} diagnosis coding (ICD-10), ABHA record link, NHCX claim format`,
        ],
        n,
      )}
    </div>
    <div class="col-r center">${architecture()}</div>
  </div>`,
);

// 13 Risks
slide(
  "Risks & Fallbacks",
  "If a service fails or gets costly, the consult continues",
  (n) => `
  <table class="tbl risk">
    <thead><tr><th>Dependency</th><th>Risk</th><th class="hl">Fallback</th></tr></thead>
    <tbody>
      <tr><th>${icon("MessageSquare", 18)} STT API</th><td>Cost or outage</td><td class="hl">Self-hosted open-source AI4Bharat models</td></tr>
      <tr><th>${icon("Cpu", 18)} LLM API</th><td>Cost or downtime</td><td class="hl">Smaller open model + rule-based dose parser</td></tr>
      <tr><th>${icon("Wifi", 18)} Internet</th><td>Weak hospital Wi-Fi</td><td class="hl">On-device STT, sync later, typing fallback</td></tr>
      <tr><th>${icon("Volume2", 18)} TTS</th><td>Unavailable</td><td class="hl">Printed instructions in the patient's language</td></tr>
      <tr><th>${icon("ShieldCheck", 18)} Accuracy</th><td>Misheard drug or dose</td><td class="hl">Read-back, confidence flags, mandatory “Confirm”</td></tr>
      <tr><th>${icon("Cross", 18)} Pharmacy adoption</th><td>Pharmacy has no software</td><td class="hl">Typed printed Rx works with zero integration</td></tr>
      <tr><th>${icon("FileCheck", 18)} Coding</th><td>Wrong diagnosis code</td><td class="hl">Doctor confirms codes; uncoded note still saves</td></tr>
    </tbody>
  </table>
  ${bullets(
    [
      `Cost target: under ₹2 of AI cost per consultation ${est("")}`,
      "Privacy: spoken consent, no stored audio, DPDP Act-aligned design",
    ],
    n,
    "tight",
  )}`,
);

// 14 GTM beachhead
slide(
  "Go-to-Market: Beachhead & Sales Motion",
  "Land with one doctor, expand to the hospital and its pharmacy",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          "Beachhead: Bengaluru private clinics and 50–200-bed hospitals",
          "Kannada, Tamil, Telugu and Hindi patients mix in one OPD",
          "Why first: fast decisions, pay for software, busiest OPDs",
          "“OPD Shadow Demo”: one live session, callbacks and minutes saved on screen",
          "In-house and nearby pharmacies see typed Rx first and pull adoption",
        ],
        n,
        "compact",
      )}
    </div>
    <div class="col-r center">
      <div class="chart-title">Land and expand</div>
      ${rings()}
    </div>
  </div>`,
);

// 15 Pricing & channels
slide(
  "Go-to-Market: Pricing & Channels",
  "Free to try, paid per doctor, licensed per hospital",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          "Free tier: 50 consultations per doctor per month",
          "Pro: per-doctor monthly subscription, ~₹999 (to validate)",
          "Hospital licence: annual per-OPD-seat contract plus admin dashboard",
          `Payers: per-claim-packet fee for insurers and TPAs, to validate ${P}`,
          "Every printed Rx carries a “Made with Dictora” footer",
        ],
        n,
      )}
    </div>
    <div class="col-r">
      <table class="tbl price">
        <thead><tr><th>Free</th><th class="hl">Pro</th><th>Hospital</th></tr></thead>
        <tbody>
          <tr><td><b>₹0</b></td><td class="hl"><b>~₹999</b> / doctor / month</td><td><b>Annual</b> per OPD seat</td></tr>
          <tr><td>50 consults / month</td><td class="hl">Unlimited consults</td><td>Admin dashboard</td></tr>
          <tr><td>Product-led trial</td><td class="hl">Clinics</td><td>Hospitals, govt pilots</td></tr>
        </tbody>
      </table>
      <div class="chart-title sm">Target share of Year-1 doctors by channel ${est("")}</div>
      ${channelBars()}
    </div>
  </div>`,
);

// 16 Roadmap
slide(
  "Growth Roadmap",
  "From 3 pilots to 5,000 doctors in 36 months",
  (n) => `
  <div class="cols">
    <div class="col-l narrow">
      ${bullets(
        [
          "Phase 1 (0–6 months): 3 pilots; Hindi, Kannada, Tamil; Rx, history",
          "Phase 2 (6–18 months): 20 hospitals, 500 doctors, paid plans, pharmacy handoff",
          "Phase 3 (18–36 months): states, 10 languages, ABHA link, claim-ready packet",
          "North-star metric: weekly confirmed consultations per doctor",
        ],
        n,
        "compact",
      )}
    </div>
    <div class="col-r wide">
      <div class="chart-title sm">Roadmap over 36 months</div>
      ${gantt()}
      <div class="chart-title sm">Doctors onboarded (target) ${est("")}</div>
      ${lineChart()}
    </div>
  </div>`,
);

// 17 Ask
slide(
  "The Ask",
  "Help us put Dictora in real OPDs",
  (n) => `
  <div class="cols">
    <div class="col-l">
      ${bullets(
        [
          "Seeking: pilot hospitals and pharmacies, clinical advisors, cloud and API credits",
          "Also seeking: one insurer or TPA as a design partner",
          "Next: live Hindi–English consultation demo at the finale",
          "Vision: every Indian prescription understood, traceable and claim-ready",
          "Contact: Team Hala Madrid · sanjaybharathis18@gmail.com",
        ],
        n,
      )}
    </div>
    <div class="col-r center">
      <div class="closing">
        ${icon("Mic", 64, C.teal, 1.6)}
        <div class="cl-name">${APP}</div>
        <div class="cl-tag">${TAGLINE}</div>
        <div class="cl-flows"><span>${icon("Cross", 18)} Pharmacy</span><span>${icon("Folder", 18)} Patient</span><span>${icon("ReceiptIndianRupee", 18)} Payer</span></div>
      </div>
    </div>
  </div>`,
);

// ---------------------------------------------------------------- page
const css = `
@font-face { font-family: "Inter Deck"; src: url("../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2") format("woff2"); font-weight: 100 900; }
@page { size: 1280px 720px; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; }
body { font-family: "Inter Deck", "Segoe UI", Arial, sans-serif; color: ${C.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.slide { width: 1280px; height: 720px; position: relative; overflow: hidden; padding: 44px 64px 0; break-after: page; background: #fff; }
.slide:last-child { break-after: auto; }
.kicker { font-size: 15px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: ${C.teal}; margin-bottom: 8px; }
h2 { font-size: 38px; line-height: 1.12; font-weight: 750; margin: 0 0 24px; color: ${C.ink}; letter-spacing: -0.015em; }
.body { height: 530px; }
footer { position: absolute; left: 64px; right: 64px; bottom: 18px; border-top: 1px solid ${C.line}; padding-top: 9px; font-size: 13px; color: ${C.ink3}; display: flex; justify-content: flex-end; }
.cols { display: flex; gap: 44px; height: 100%; }
.col-l { flex: 0 0 500px; } .col-r { flex: 1; min-width: 0; }
.col-l.narrow { flex-basis: 410px; } .col-l.wide2 { flex-basis: 640px; }
.col-r.center { display: flex; flex-direction: column; align-items: center; }
.bullets { list-style: none; margin: 0 0 16px; padding: 0; }
.bullets li { position: relative; padding-left: 26px; font-size: 22px; line-height: 1.32; margin-bottom: 16px; }
.bullets li::before { content: ""; position: absolute; left: 0; top: 10px; width: 10px; height: 10px; border-radius: 2px; background: ${C.teal}; }
.bullets.compact li { font-size: 20px; margin-bottom: 12px; } .bullets.compact li::before { top: 9px; }
.bullets.tight li { font-size: 19px; margin-bottom: 8px; } .bullets.tight li::before { top: 8px; }
.tag { display: inline-block; font-size: 11.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; border-radius: 4px; padding: 2px 6px; vertical-align: 2px; white-space: nowrap; }
.tag-b { background: ${C.tealTint}; color: ${C.tealDark}; border: 1px solid ${C.tealMid}; }
.tag-e { background: ${C.coralTint}; color: ${C.coralText}; border: 1px solid #FDBA74; }
.tag-p { background: #fff; color: ${C.ink2}; border: 1px dashed ${C.ink3}; }
.src { font-size: 13.5px; color: ${C.ink2}; margin: 6px 0 0; line-height: 1.4; }
.chart-title { font-size: 18px; font-weight: 700; margin: 2px 0 10px; color: ${C.ink}; }
.chart-title.sm { font-size: 16px; margin: 0 0 4px; }
.note { font-size: 17px; color: ${C.ink2}; margin: 8px 0 0; } .note.big { font-size: 19px; color: ${C.ink}; }
.caption { font-size: 13.5px; color: ${C.ink3}; margin: 10px 0 0; }
svg text { font-family: "Inter Deck", "Segoe UI", Arial, sans-serif; }
.ax { font-size: 13px; fill: ${C.ink2}; } .axl { font-size: 14px; font-weight: 600; fill: ${C.ink2}; }
.dl { font-size: 15px; font-weight: 600; } .dlb { font-size: 17px; font-weight: 700; } .dlm { font-size: 15.5px; font-weight: 700; }
.dls { font-size: 13px; font-weight: 600; } .dlsb { font-size: 14px; font-weight: 700; } .dlxs { font-size: 12px; font-weight: 600; }
.kick { font-size: 11px; font-weight: 700; letter-spacing: .08em; } .pill { font-size: 10.5px; font-weight: 700; letter-spacing: .03em; }
/* title */
.slide.title { padding: 0 96px; }
.title-wrap { position: absolute; top: 120px; left: 96px; right: 96px; }
.icons-row { display: flex; gap: 26px; margin-bottom: 36px; }
h1 { font-size: 76px; line-height: 1.08; font-weight: 800; margin: 0 0 26px; color: ${C.teal}; letter-spacing: -0.02em; }
h1 .tl { color: ${C.ink}; font-weight: 750; font-size: 50px; letter-spacing: -0.015em; } h1 .colon { color: ${C.teal}; }
.bullets.subtitle li { font-size: 26px; color: ${C.ink2}; margin-bottom: 10px; } .bullets.subtitle li::before { top: 12px; background: ${C.coral}; }
.rule { width: 120px; height: 6px; background: ${C.coral}; border-radius: 3px; margin: 22px 0 22px; }
.meta { font-size: 20px; color: ${C.ink2}; margin: 0; }
/* timeline */
.timeline { list-style: none; margin: 0; padding: 0 0 0 8px; position: relative; }
.timeline::before { content: ""; position: absolute; left: 25px; top: 20px; bottom: 30px; width: 3px; background: ${C.tealMid}; }
.timeline li { display: flex; align-items: center; gap: 22px; margin-bottom: 20px; position: relative; }
.timeline .dot { flex: 0 0 36px; height: 36px; border-radius: 50%; background: ${C.teal}; color: #fff; font-weight: 700; font-size: 18px; display: grid; place-items: center; z-index: 1; }
.timeline .bubble { display: inline-flex; align-items: center; gap: 10px; background: ${C.coralTint}; border: 1.6px solid ${C.coral}; border-radius: 18px 18px 18px 4px; padding: 11px 18px; font-size: 22px; font-weight: 650; flex: 0 0 490px; white-space: nowrap; }
.timeline .to { font-size: 26px; color: ${C.ink3}; } .timeline .res { font-size: 20px; white-space: nowrap; color: ${C.ink}; }
.after5 { display: flex; align-items: center; gap: 14px; margin: 4px 0 0 66px; }
.after5 .lbl { font-size: 16px; font-weight: 700; color: ${C.ink2}; }
.otag { display: inline-flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 600; border: 1.4px solid ${C.teal}; background: ${C.tealTint}; border-radius: 8px; padding: 7px 12px; }
.otag.planned { border: 1.4px dashed ${C.ink3}; background: ${C.greyTint}; color: ${C.ink2}; }
/* tables */
.tbl { width: 100%; border-collapse: collapse; font-size: 18px; }
.tbl th, .tbl td { border-bottom: 1px solid ${C.line}; padding: 12px 12px; text-align: left; vertical-align: middle; }
.tbl thead th { font-size: 14.5px; text-transform: uppercase; letter-spacing: .05em; color: ${C.ink2}; border-bottom: 2px solid ${C.ink3}; }
.tbl tbody th { font-weight: 700; color: ${C.ink}; white-space: nowrap; }
.tbl tbody th .icon { vertical-align: -3px; margin-right: 6px; }
.tbl .hl { background: ${C.tealTint}; }
.tbl thead th.hl { color: ${C.tealDark}; border-bottom-color: ${C.teal}; }
.tbl.why td, .tbl.why th { padding: 11px 12px; }
.tbl.est { font-size: 16.5px; margin-bottom: 18px; } .tbl.est td, .tbl.est th { padding: 9px 12px; }
.tbl.risk { font-size: 17px; margin-bottom: 16px; } .tbl.risk td, .tbl.risk th { padding: 10px 12px; }
.tbl.who { font-size: 16.5px; margin-bottom: 14px; } .tbl.who td, .tbl.who th { padding: 10px 10px; } .tbl.who td.hl { white-space: nowrap; }
.tbl.price { font-size: 15px; margin-bottom: 20px; } .tbl.price td, .tbl.price th { padding: 8px 10px; text-align: center; }
/* visits */
.visits { display: flex; gap: 14px; }
.visit { flex: 1; border: 1.4px solid ${C.teal}; border-radius: 12px; padding: 12px 14px; background: #fff; display: flex; flex-direction: column; }
.visit .vd { font-size: 16px; font-weight: 800; color: ${C.teal}; margin-bottom: 8px; }
.visit dl { margin: 0; font-size: 13.5px; line-height: 1.35; flex: 1; }
.visit dt { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: ${C.ink3}; margin-top: 6px; }
.visit dd { margin: 1px 0 0; font-weight: 600; color: ${C.ink}; }
.stamps { display: flex; flex-direction: column; gap: 5px; margin-top: 10px; }
.stamp { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: ${C.tealDark}; background: ${C.tealTint}; border: 1px solid ${C.tealMid}; border-radius: 6px; padding: 3px 8px; align-self: flex-start; }
.date-axis { display: flex; gap: 14px; margin-top: 12px; border-top: 2px solid ${C.ink3}; padding-top: 0; }
.date-axis .tick { flex: 1; text-align: center; font-size: 13px; font-weight: 600; color: ${C.ink2}; position: relative; padding-top: 14px; }
.date-axis .tick span { position: absolute; top: -7px; left: 50%; margin-left: -6px; width: 12px; height: 12px; border-radius: 50%; background: ${C.coral}; }
.axl-html { text-align: center; font-size: 14px; font-weight: 600; color: ${C.ink2}; margin-top: 6px; }
/* kpis */
.kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.kpi { border: 1px solid ${C.line}; border-radius: 12px; padding: 12px 16px; height: 232px; display: flex; flex-direction: column; gap: 5px; }
.kpi.minor { background: ${C.greyTint}; border-style: dashed; }
.kn { font-size: 42px; font-weight: 800; line-height: 1; letter-spacing: -0.02em; } .kn.c { color: ${C.coral}; } .kn.t { color: ${C.teal}; } .kn.g { color: ${C.ink3}; font-size: 34px; }
.kl { font-size: 18px; font-weight: 700; margin-bottom: 2px; } .kpi.minor .kl { font-size: 16px; color: ${C.ink2}; }
.kb, .kd { font-size: 13.5px; line-height: 1.38; color: ${C.ink2}; }
/* closing */
.closing { margin-top: 30px; border: 1.6px solid ${C.teal}; background: ${C.tealTint}; border-radius: 16px; padding: 36px 40px; text-align: center; width: 100%; }
.cl-name { font-size: 56px; font-weight: 800; color: ${C.teal}; margin-top: 10px; }
.cl-tag { font-size: 24px; font-weight: 650; color: ${C.ink}; margin-top: 6px; }
.cl-flows { display: flex; justify-content: center; gap: 12px; margin-top: 22px; }
.cl-flows span { display: inline-flex; align-items: center; gap: 6px; font-size: 16px; font-weight: 600; background: #fff; border: 1px solid ${C.tealMid}; border-radius: 8px; padding: 6px 12px; }
`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${APP} pitch deck</title><style>${css}</style></head>
<body>${slides.join("\n")}</body></html>`;

if (slides.length !== EXPECTED_SLIDES)
  problems.push(`expected ${EXPECTED_SLIDES} slides, got ${slides.length}`);
const out = new URL("./dictora-deck.html", import.meta.url);
writeFileSync(out, html);
console.log(`wrote ${slides.length} slides to ${out.pathname}`);
if (problems.length) {
  console.error("RULE PROBLEMS:\n" + problems.join("\n"));
  process.exitCode = 1;
}
