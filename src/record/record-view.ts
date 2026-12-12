import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import { dateTimeText } from "../../shared/record/share-ui.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, Brief, SharedTimeline } from "../../shared/schemas/record.ts";
import type { Access } from "./access.ts";
import { actionsView } from "./actions.ts";
import { askView } from "./ask-view.ts";
import { briefView } from "./brief-view.ts";
import { renderCover } from "./panel-cover.ts";
import type { PanelCtx } from "./panel-ctx.ts";
import { renderSimilar } from "./panel-similar.ts";
import type { OpenSource } from "./source.ts";
import { timelineView } from "./timeline-view.ts";

const SEX: Record<string, string> = { F: "Female", M: "Male", O: "Other" };

const failed = (what: string, err: unknown) =>
  h(
    "p",
    { class: "error-text", role: "alert" },
    `Couldn't load the ${what}. `,
    err instanceof ApiErr ? `${err.message} ${err.hint}` : "Try again.",
  );

/**
 * Her shared record, once she has said yes (R2–R7): who she is and until when, the brief, "Ask her record",
 * the consult or note, her timeline, and the similar-patients and cover panels with this access.
 */
export async function renderRecord(
  host: HTMLElement,
  access: Access,
  cfg: AppConfig,
  status: AccessStatus,
  open: OpenSource,
): Promise<void> {
  const p = status.patient!;
  const briefHost = h(
    "div",
    {},
    h("p", { class: "muted", role: "status" }, icon("loader"), " Building the brief…"),
  );
  const timelineHost = h("div");
  const similar = h("div");
  const cover = h("div");
  const loadTimeline = () =>
    access
      .call<SharedTimeline>("GET", "/timeline")
      .then((t) => replace(timelineHost, timelineView(t, open)))
      .catch((err: unknown) => {
        if (!(err instanceof ApiErr && err.status === 403)) replace(timelineHost, failed("timeline", err));
      });
  const about = [
    p.ageYears != null ? `${p.ageYears} years` : null,
    p.sex ? SEX[p.sex] : null,
    `speaks ${LANGUAGES.find((l) => l.code === p.language)?.name ?? p.language}`,
  ].filter(Boolean);

  replace(
    host,
    h(
      "section",
      { class: "card stack" },
      h(
        "div",
        { class: "row between" },
        h("h1", {}, icon("share"), ` ${p.name}`),
        status.expiresAt
          ? h(
              "span",
              { class: "chip verified" },
              `Shared with you until ${dateTimeText(status.expiresAt, "en-IN")}`,
            )
          : null,
      ),
      h("p", {}, about.join(" · ")),
      h(
        "p",
        { class: "small muted" },
        "She shared this from her Dictora app and sees what you open. Only what she didn't hide is shown.",
      ),
    ),
    briefHost,
    askView(access, cfg, open),
    actionsView(access, cfg, status, () => void loadTimeline()),
    timelineHost,
    // One under the other: side by side, the short similar panel left a tall empty column beside the cover one.
    h("div", { class: "stack" }, similar, cover),
  );

  const brief = await access.call<Brief>("GET", "/brief").catch((err: unknown) => {
    if (!(err instanceof ApiErr && err.status === 403)) replace(briefHost, failed("brief", err));
    return null;
  });
  if (brief) replace(briefHost, briefView(brief, open));
  await loadTimeline();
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
