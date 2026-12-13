import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace, type IconName } from "../lib/dom.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import { dateTimeText } from "../../shared/record/share-ui.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, Brief, SharedTimeline } from "../../shared/schemas/record.ts";
import type { Access } from "./access.ts";
import { actionCard } from "./actions.ts";
import { askView } from "./ask-view.ts";
import { briefView } from "./brief-view.ts";
import { renderCover } from "./panel-cover.ts";
import type { PanelCtx } from "./panel-ctx.ts";
import { renderSimilar } from "./panel-similar.ts";
import type { OpenSource } from "./source.ts";
import { timelineView } from "./timeline-view.ts";

const SEX: Record<string, string> = { F: "woman", M: "man" };

const failed = (what: string, err: unknown, retry: () => void) =>
  h(
    "div",
    { class: "rec-failed", role: "alert" },
    h(
      "p",
      {},
      `Couldn't load the ${what}. `,
      err instanceof ApiErr ? `${err.message} ${err.hint}` : "Try again.",
    ),
    h("button", { class: "btn sm", type: "button", onclick: retry }, icon("reset"), "Try again"),
  );

const skeleton = (rows: number) =>
  h(
    "div",
    { class: "rec-skel", role: "status", "aria-label": "Loading" },
    h("span", { class: "skel rec-skel-title" }),
    Array.from({ length: rows }, () => h("span", { class: "skel" })),
  );

/** Her allergies as one chip in the head, so they are seen before anything else. */
function allergyChip(brief: Brief): HTMLElement | null {
  const names = brief.allergies.map((a) => a.text);
  if (!names.length) return null;
  return h(
    "span",
    { class: "badge danger" },
    icon("alert", { fill: true }),
    `${names.length === 1 ? "Allergy" : "Allergies"}: ${names.join(", ")}`,
  );
}

type TabId = "brief" | "timeline" | "ask";
const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: "brief", label: "In brief", icon: "clipboard" },
  { id: "timeline", label: "Timeline", icon: "history" },
  { id: "ask", label: "Ask her record", icon: "search" },
];

/**
 * Tabs in the consult's step-bar look: the white highlight slides to the chosen one. Arrow keys, Home and End move
 * between them (the WAI-ARIA tabs pattern); the chosen tab is kept in the address, so a reload stays on it.
 */
function tabs(panels: Record<TabId, HTMLElement>, onShow: (id: TabId) => void): HTMLElement {
  const fromHash = location.hash.slice(1) as TabId;
  let at = Math.max(
    0,
    TABS.findIndex((t) => t.id === fromHash),
  );
  const buttons = TABS.map((t, i) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `tab-${t.id}`,
        "aria-controls": `tabpanel-${t.id}`,
        "aria-selected": String(i === at),
        tabindex: i === at ? 0 : -1,
      },
      icon(t.icon),
      t.label,
    ),
  );
  const bar = h(
    "nav",
    {
      class: "steps rec-tabs",
      role: "tablist",
      "aria-label": "Her record",
      style: `--n:${TABS.length};--i:${at}`,
    },
    h("i", { class: "hl", "aria-hidden": "true" }),
    buttons,
  );
  const show = (i: number, animate: boolean) => {
    at = i;
    bar.style.setProperty("--i", String(i));
    TABS.forEach((t, j) => {
      const on = j === i;
      buttons[j]!.setAttribute("aria-selected", String(on));
      buttons[j]!.tabIndex = on ? 0 : -1;
      panels[t.id].hidden = !on;
      panels[t.id].classList.toggle("enter", on && animate);
    });
    history.replaceState(null, "", i === 0 ? location.pathname + location.search : `#${TABS[i]!.id}`);
    onShow(TABS[i]!.id);
  };
  buttons.forEach((b, i) => b.addEventListener("click", () => i !== at && show(i, true)));
  bar.addEventListener("keydown", (e) => {
    const next =
      e.key === "ArrowRight"
        ? (at + 1) % TABS.length
        : e.key === "ArrowLeft"
          ? (at + TABS.length - 1) % TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? TABS.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    show(next, false);
    buttons[next]!.focus();
  });
  TABS.forEach((t, j) => (panels[t.id].hidden = j !== at));
  return bar;
}

/**
 * Her shared record, once she has said yes, in the consult's language: who she is with her allergy and
 * until when she shares, then her record in three tabs (the next-doctor brief, her timeline, "Ask her record"),
 * and at the side the one main action (see her today, or a guest's note) and the rarer parts (patients like her,
 * cover) as rows that open a sheet.
 */
export async function renderRecord(
  host: HTMLElement,
  access: Access,
  cfg: AppConfig,
  status: AccessStatus,
  open: OpenSource,
): Promise<void> {
  const p = status.patient!;
  const about = [
    p.ageYears != null ? String(p.ageYears) : null,
    p.sex ? SEX[p.sex] : null,
    `speaks ${languageName(p.language)}`,
  ].filter(Boolean);
  const chips = h(
    "div",
    { class: "chips2" },
    status.expiresAt
      ? h(
          "span",
          {
            class: "badge ok",
            title:
              "She shared this from her Dictora app. She sees each part you open, and can stop sharing at any time.",
          },
          icon("share"),
          `Shared by her, until ${dateTimeText(status.expiresAt, "en-IN")}`,
        )
      : null,
  );

  const ask = askView(access, cfg, open);
  const panels: Record<TabId, HTMLElement> = {
    brief: h(
      "section",
      { class: "panel rec-panel", role: "tabpanel", id: "tabpanel-brief", "aria-labelledby": "tab-brief" },
      skeleton(6),
    ),
    timeline: h(
      "section",
      {
        class: "panel rec-panel",
        role: "tabpanel",
        id: "tabpanel-timeline",
        "aria-labelledby": "tab-timeline",
      },
      skeleton(4),
    ),
    ask: h(
      "section",
      { class: "panel rec-panel", role: "tabpanel", id: "tabpanel-ask", "aria-labelledby": "tab-ask" },
      ask.el,
    ),
  };
  const similar = h("div", { class: "rec-side-rows" });
  const cover = h("div", { class: "rec-side-rows" });

  const loadTimeline = (): Promise<void> =>
    access
      .call<SharedTimeline>("GET", "/timeline")
      .then((t) => replace(panels.timeline, timelineView(t, open)))
      .catch((err: unknown) => {
        if (!(err instanceof ApiErr && err.status === 403))
          replace(
            panels.timeline,
            failed("timeline", err, () => void loadTimeline()),
          );
      });

  replace(
    host,
    h(
      "header",
      { class: "pstrip rec-head enter" },
      h("div", {}, h("h1", {}, p.name), h("div", { class: "facts" }, `${about.join(", ")}.`)),
      chips,
    ),
    h(
      "div",
      { class: "qgrid rec-grid" },
      h(
        "div",
        { class: "rec-main enter", style: "--d:60" },
        // Leaving the Ask tab closes its mic: it never listens for a box that isn't showing.
        tabs(panels, (id) => id !== "ask" && ask.cancelMic()),
        panels.brief,
        panels.timeline,
        panels.ask,
      ),
      h(
        "aside",
        { class: "rec-side enter", style: "--d:120" },
        actionCard(access, cfg, status, () => void loadTimeline()),
        h(
          "section",
          { class: "side-card rec-more-card", "aria-labelledby": "more-title" },
          h("h2", { id: "more-title" }, "More about her"),
          similar,
          cover,
        ),
      ),
    ),
  );

  const loadBrief = (): Promise<Brief | null> =>
    access.call<Brief>("GET", "/brief").then(
      (b) => {
        replace(panels.brief, briefView(b, open));
        const allergy = allergyChip(b);
        if (allergy && !chips.querySelector(".badge.danger")) chips.prepend(allergy);
        return b;
      },
      (err: unknown) => {
        if (!(err instanceof ApiErr && err.status === 403))
          replace(
            panels.brief,
            failed("brief", err, () => void loadBrief()),
          );
        return null;
      },
    );

  const [brief] = await Promise.all([loadBrief(), loadTimeline()]);
  if (!host.contains(similar)) return; // the access ended meanwhile
  const ctx: PanelCtx = {
    api,
    accessId: access.id ?? "",
    patientId: p.id,
    procedure: brief?.procedure?.id ?? null,
    lang: "en-IN",
  };
  // Cover (pre-authorisation, papers) is for a planned procedure; once her notes record it as done, hide it.
  if (brief?.procedure?.status === "done") {
    cover.remove();
    await renderSimilar(similar, ctx);
    return;
  }
  await Promise.all([renderSimilar(similar, ctx), renderCover(cover, ctx)]);
}
