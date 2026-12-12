import { h, icon, replace } from "../lib/dom.ts";
import {
  DOCTOR,
  PATIENTS,
  STATUS_LABEL,
  patientOf,
  pharmacyOf,
  visitOf,
  visitsOf,
  type Medicine,
} from "./data.ts";
import { orders } from "./store.ts";
import {
  button,
  crumbs,
  detailPanel,
  empty,
  fmtDay,
  link,
  pageHead,
  rxTable,
  stat,
  summaryPanel,
  tabs,
  verifiedNote,
} from "./ui.ts";

/**
 * Doctor flow. Patients list → one patient with their sessions → one session (summary, details,
 * prescription) → or a new session (consent → talk → review → read back → confirm).
 */

export const doctorNav = [
  {
    href: "#/doctor",
    label: "Patients",
    match: (r: string) => r === "doctor" || r.startsWith("doctor/patient"),
  },
  { href: "#/doctor/queue", label: "Today's queue", match: (r: string) => r === "doctor/queue" },
];

export function patients(): HTMLElement {
  const list = h("div", { class: "table-wrap" });
  const search = h("input", {
    type: "search",
    placeholder: "Search by name or phone",
    "aria-label": "Search patients",
    autocomplete: "off",
  });
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = PATIENTS.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.phone.replace(/\s/g, "").includes(q),
    );
    replace(
      list,
      rows.length
        ? h(
            "table",
            { class: "data" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                ["Patient", "Age · Sex", "Language", "Last visit", "Sessions", ""].map((t) =>
                  h("th", { scope: "col" }, t),
                ),
              ),
            ),
            h(
              "tbody",
              {},
              rows.map((p) => {
                const vs = visitsOf(p.id);
                return h(
                  "tr",
                  {},
                  h(
                    "td",
                    {},
                    h("a", { href: `#/doctor/patient/${p.id}` }, h("strong", {}, p.name)),
                    p.allergies.length
                      ? h("span", { class: "chip danger" }, `Allergy: ${p.allergies.join(", ")}`)
                      : null,
                  ),
                  h("td", {}, `${p.age} · ${p.sex}`),
                  h("td", {}, p.language),
                  h("td", {}, vs[0] ? fmtDay(vs[0].date) : "—"),
                  h("td", {}, vs.length),
                  h(
                    "td",
                    {},
                    p.inQueueToday ? h("span", { class: "chip waiting" }, "In queue today") : null,
                    link(`#/doctor/patient/${p.id}`, "Open"),
                  ),
                );
              }),
            ),
          )
        : empty("No patient matches that."),
    );
  };
  search.addEventListener("input", draw);
  draw();
  return h(
    "div",
    { class: "stack" },
    pageHead("Patients", `${DOCTOR.hospital}`, link("#/doctor/new", "New session", "plus", "btn primary")),
    h(
      "div",
      { class: "stats" },
      stat(PATIENTS.length, "Patients"),
      stat(PATIENTS.filter((p) => p.inQueueToday).length, "In queue today"),
      stat(orders().length, "Orders sent to pharmacies"),
    ),
    h("div", { class: "card stack" }, h("label", { class: "field" }, "Find a patient", search), list),
  );
}

export function queue(): HTMLElement {
  const waiting = PATIENTS.filter((p) => p.inQueueToday);
  return h(
    "div",
    { class: "stack" },
    pageHead("Today's queue", "Patients waiting for you"),
    h(
      "div",
      { class: "board" },
      waiting.map((p, i) =>
        h(
          "article",
          { class: "board-card" },
          h(
            "header",
            {},
            h("span", { class: "token" }, 501 + i),
            h(
              "div",
              {},
              h("strong", {}, p.name),
              h("div", { class: "muted small" }, `${p.age} · ${p.sex} · ${p.language}`),
            ),
          ),
          p.conditions.length ? h("p", { class: "muted small" }, p.conditions.join(" · ")) : null,
          h(
            "div",
            { class: "row" },
            link(`#/doctor/new?patient=${p.id}`, "Start session", "mic", "btn primary"),
            link(`#/doctor/patient/${p.id}`, "Open record"),
          ),
        ),
      ),
    ),
  );
}

export function patient(id: string): HTMLElement {
  const p = patientOf(id);
  const vs = visitsOf(p.id);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Patients", "#/doctor"], p.name),
    pageHead(
      p.name,
      `${p.age} · ${p.sex} · ${p.language} · ${p.phone}`,
      link(`#/doctor/new?patient=${p.id}`, "New session", "plus", "btn primary"),
    ),
    h(
      "div",
      { class: "card row wrap" },
      p.allergies.length
        ? h("span", { class: "chip danger" }, icon("alert"), `Allergies: ${p.allergies.join(", ")}`)
        : h("span", { class: "chip" }, "No known allergies"),
      p.conditions.map((c) => h("span", { class: "chip info" }, c)),
    ),
    h("h2", {}, "Sessions"),
    vs.length
      ? h(
          "ol",
          { class: "timeline" },
          vs.map((v) =>
            h(
              "li",
              {},
              h("span", { class: "when" }, fmtDay(v.date)),
              h(
                "a",
                { class: "card stack tl-card", href: `#/doctor/session/${v.id}` },
                h("strong", {}, v.complaint),
                h("span", { class: "muted" }, v.diagnosis),
                h("span", { class: "faint small" }, `${v.rx.length} medicines`),
              ),
            ),
          ),
        )
      : empty("No sessions yet. Start the first one."),
  );
}

export function session(id: string, start = "summary"): HTMLElement {
  const v = visitOf(id);
  if (!v) return empty("That session was not found.");
  const p = patientOf(v.patientId);
  const sent = orders().filter((o) => o.visitId === v.id);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Patients", "#/doctor"], [p.name, `#/doctor/patient/${p.id}`], fmtDay(v.date)),
    pageHead(
      v.complaint,
      `${p.name} · ${fmtDay(v.date)}`,
      link(`#/doctor/session/${v.id}/rx`, "Prescription", "pill"),
    ),
    tabs(
      [
        { id: "summary", label: "Summary" },
        { id: "details", label: "Full record" },
        { id: "rx", label: "Prescription" },
      ],
      start,
      (tab) =>
        tab === "summary"
          ? summaryPanel(v)
          : tab === "details"
            ? detailPanel(v)
            : h(
                "div",
                { class: "stack" },
                rxTable(v.rx),
                sent.length
                  ? h(
                      "div",
                      { class: "card stack" },
                      h("strong", {}, "Where this prescription went"),
                      sent.map((o) =>
                        h(
                          "p",
                          {},
                          `${pharmacyOf(o.pharmacyId).name} · `,
                          h("span", { class: "chip" }, STATUS_LABEL[o.status]),
                        ),
                      ),
                    )
                  : h("p", { class: "muted" }, "The patient has not sent this to a pharmacy yet."),
              ),
    ),
    verifiedNote(),
  );
}

export function prescription(id: string): HTMLElement {
  const v = visitOf(id);
  if (!v) return empty("That prescription was not found.");
  const p = patientOf(v.patientId);
  return h(
    "div",
    { class: "stack" },
    crumbs(
      ["Patients", "#/doctor"],
      [p.name, `#/doctor/patient/${p.id}`],
      [fmtDay(v.date), `#/doctor/session/${v.id}`],
      "Prescription",
    ),
    pageHead(
      "Prescription",
      `${p.name}, ${p.age} · ${DOCTOR.name}`,
      button("Print", () => window.print(), "btn", "printer"),
    ),
    p.allergies.length
      ? h("p", { class: "chip danger" }, icon("alert"), `Allergies: ${p.allergies.join(", ")}`)
      : null,
    rxTable(v.rx),
    h("p", { class: "card" }, v.plan),
    verifiedNote(),
  );
}

const STEPS = ["Consent", "Talk", "Review", "Read back", "Confirm"] as const;

/** New session: a five-step stepper. The doctor stays the author: every line is a draft until confirmed. */
export function newSession(patientId: string | null): HTMLElement {
  let step = 0;
  let chosen = patientId ?? PATIENTS[0]!.id;
  let consent = false;
  let recording = false;
  const heard = [
    "Right knee pain for three weeks, worse on stairs.",
    "BP one thirty-eight over eighty-six. Knee swelling mild, crepitus present.",
    "Osteoarthritis right knee. Paracetamol six fifty twice a day, five days. Aceclofenac at night, seven days.",
  ];
  const rows: Medicine[] = [
    {
      id: "d1",
      name: "Paracetamol",
      strength: "650 mg",
      form: "Tablet",
      dose: "1 tablet · morning-night · after food",
      days: 5,
    },
    {
      id: "d2",
      name: "Aceclofenac",
      strength: "100 mg",
      form: "Tablet",
      dose: "1 tablet · night · after food",
      days: 7,
    },
  ];
  const confirmed = new Set<string>();
  const root = h("div", { class: "stack" });

  const stepper = () =>
    h(
      "ol",
      { class: "stepper", "aria-label": "Steps" },
      STEPS.map((s, i) =>
        h(
          "li",
          { class: i === step ? "now" : i < step ? "done" : "", "aria-current": i === step ? "step" : null },
          h("span", {}, i + 1),
          s,
        ),
      ),
    );

  const body = (): Node => {
    if (step === 0)
      return h(
        "div",
        { class: "card stack" },
        h(
          "label",
          { class: "field" },
          "Patient",
          (() => {
            const s = h(
              "select",
              {
                onchange: (e: Event) => {
                  chosen = (e.target as HTMLSelectElement).value;
                  draw();
                },
              },
              PATIENTS.map((p) =>
                h(
                  "option",
                  { value: p.id, selected: p.id === chosen ? true : null },
                  `${p.name} · ${p.age} · ${p.language}`,
                ),
              ),
            );
            return s;
          })(),
        ),
        h(
          "p",
          { class: "muted" },
          `Ask ${patientOf(chosen).name.split(" ")[0]} in ${patientOf(chosen).language} for permission to record.`,
        ),
        h(
          "label",
          { class: "row" },
          h("input", {
            type: "checkbox",
            checked: consent ? true : null,
            onchange: (e: Event) => {
              consent = (e.target as HTMLInputElement).checked;
              draw();
            },
          }),
          "The patient said yes to being recorded",
        ),
      );
    if (step === 1)
      return h(
        "div",
        { class: "card stack" },
        h(
          "div",
          { class: "row" },
          button(
            recording ? "Stop" : "Start talking",
            () => {
              recording = !recording;
              draw();
            },
            recording ? "btn danger" : "btn primary lg",
            recording ? "stop" : "mic",
          ),
          recording ? h("span", { class: "chip waiting" }, "Listening…") : null,
        ),
        h(
          "ul",
          { class: "stack" },
          (recording ? heard : heard.slice(0, 0)).map((t) => h("li", { class: "ai-draft" }, t)),
        ),
        recording
          ? null
          : h("p", { class: "muted" }, "Speak with the patient in any language. Dictora listens and writes."),
      );
    if (step === 2)
      return h(
        "div",
        { class: "card stack" },
        h("p", { class: "ai-tag" }, "AI draft: nothing here is final until you confirm"),
        detailPanel({
          id: "draft",
          patientId: chosen,
          date: "",
          complaint: "",
          diagnosis: "Osteoarthritis, right knee",
          summary: "",
          history: heard[0]!,
          vitals: "BP 138/86",
          findings: "Mild swelling, crepitus",
          plan: "Medicines 7 days, exercises, review in 2 weeks",
          rx: rows,
        }),
        rxTable(rows),
      );
    if (step === 3)
      return h(
        "div",
        { class: "card stack" },
        h("p", { class: "muted" }, "Each medicine is read back. Say yes, or correct it."),
        rows.map((m) =>
          h(
            "div",
            { class: "row between" },
            h("span", {}, `${m.name} ${m.strength} · ${m.dose} · ${m.days} days`),
            confirmed.has(m.id)
              ? h("span", { class: "chip verified" }, icon("check"), "Yes")
              : button(
                  "Yes, correct",
                  () => {
                    confirmed.add(m.id);
                    draw();
                  },
                  "btn sm",
                ),
          ),
        ),
      );
    return h(
      "div",
      { class: "card stack" },
      h("h2", {}, "Ready to confirm"),
      h(
        "p",
        {},
        `${rows.length} medicines read back and accepted. Confirming locks the note and sends the prescription to ${patientOf(chosen).name.split(" ")[0]}'s phone.`,
      ),
      h(
        "div",
        { class: "row" },
        link(`#/doctor/patient/${chosen}`, "Confirm and finish", "check", "btn primary lg"),
      ),
    );
  };

  const canNext = () => (step === 0 ? consent : step === 3 ? rows.every((m) => confirmed.has(m.id)) : true);

  const draw = () =>
    replace(
      root,
      crumbs(["Patients", "#/doctor"], "New session"),
      pageHead("New session"),
      stepper(),
      body(),
      step < STEPS.length - 1
        ? h(
            "div",
            { class: "row between" },
            step
              ? button(
                  "Back",
                  () => {
                    step--;
                    draw();
                  },
                  "btn",
                  "left",
                )
              : h("span", {}),
            h(
              "button",
              {
                class: "btn primary",
                type: "button",
                disabled: canNext() ? null : true,
                onclick: () => {
                  step++;
                  draw();
                },
              },
              "Next",
              icon("right"),
            ),
          )
        : null,
    );
  draw();
  return root;
}
