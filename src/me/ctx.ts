import type { api } from "../lib/api.ts";
import type { SpeakResult } from "../voice/speak.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { Account, Profile } from "../../shared/schemas/platform.ts";
import type { Vars } from "../../shared/i18n/t.ts";

/**
 * What every view of the patient app gets (docs/design.md). A view is a module in
 * `src/me/views/` exporting `render(ctx: ViewCtx): Promise<void>`; `src/me/main.ts` routes `#/<view>`
 * to it. A view draws into `ctx.el` only, and takes every string from `ctx.t`.
 */

/** Who is signed in: the phone account and every profile it may open (her own, or family's). */
export type MeSession = { account: Account; profiles: Profile[] };

/** Route parameters: `#/visit?id=v1` → `{ id: "v1" }`. */
export type Params = Record<string, string>;

/** A yes or no, said or tapped. `answer` is null when she closed the question without answering. */
export type YesNoResult = {
  answer: "yes" | "no" | null;
  method: "voice" | "tap";
  /** What the microphone heard, as said (for the consent record); null for a tap. */
  heard: string | null;
};

export type AskYesNoOptions = {
  /** A heading above the question. */
  title?: string;
  /** Say the question aloud before listening (default true). */
  speak?: boolean;
  /** The words on the yes button (default "Yes"), for a confirm such as "Yes, stop sharing". */
  yes?: string;
  /** The words on the no button (default "No"). */
  no?: string;
  /** Yes undoes something (stop sharing, remove): the yes button is red. */
  danger?: boolean;
  /** Voice on (default): the question is said and the mic listens. Off: a tap-only confirm sheet. */
  voice?: boolean;
};

export type ViewCtx = {
  /** The API client: `api(method, "/me/…", body?)`; the session cookie goes with it. */
  api: typeof api;
  session: MeSession;
  /** The profile open now: hers, or one shared with this account as family. */
  patient: Profile;
  /** The language shown and spoken: the account's own choice, else the profile's language. */
  lang: LangCode;
  /** `t()` in `lang`: `ctx.t("me.home.hello", { name })`. */
  t: (key: string, vars?: Vars) => string;
  /** Opens another view: `go("visit", { id })` → `#/visit?id=…`. */
  go: (view: string, params?: Params) => void;
  /** Says `text` in `lang` (cloud voice when the server has one, else the browser's). Never while a mic is open. */
  speak: (text: string) => Promise<SpeakResult>;
  /** Says the question, then listens for yes or no in `lang` (`parseYesNo`); two big buttons answer by tap. */
  askYesNo: (prompt: string, opts?: AskYesNoOptions) => Promise<YesNoResult>;
  /** Where the view draws. */
  el: HTMLElement;
  /** `/api/config`: demo mode, AI mode, speech provider. */
  cfg: AppConfig;
  /** This route's parameters. */
  params: Params;
  /** Reloads the session (profiles, languages) and draws the current view again. */
  refresh: () => Promise<void>;
};

/** A patient app view. */
export type View = (ctx: ViewCtx) => Promise<void>;

/** What sign-in and the profile picker get: no profile is open yet. */
export type StartCtx = {
  api: typeof api;
  session: MeSession | null;
  lang: LangCode;
  t: (key: string, vars?: Vars) => string;
  el: HTMLElement;
  cfg: AppConfig;
  params: Params;
  /** Signed in: keep the session and go on to the profiles (or straight home with one). */
  signedIn: (session: MeSession) => void;
  /** Open this profile and go home. */
  choose: (patientId: string) => void;
  refresh: () => Promise<void>;
};
