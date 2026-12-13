import { h, replace } from "../lib/dom.ts";
import type { Vars } from "../../shared/i18n/t.ts";

type T = (key: string, vars?: Vars) => string;

/**
 * One screen's note (shared/i18n/ui/guide.ts): its title, one line on what it is for, and what to try. `names` maps
 * a `{name}` in a step to the key of the button it names, so the note uses the screen's own label, in bold.
 */
type Note = {
  title: string;
  line: string;
  steps: readonly string[];
  /** Steps for the demo only (demo numbers and codes). */
  demo?: readonly string[];
  names?: Readonly<Record<string, string>>;
};

const LABEL = "guide.label";

const NOTES: Readonly<Record<string, Note>> = {
  signin: {
    title: "me.signin.title",
    line: "guide.signin.line",
    steps: ["guide.signin.1", "guide.signin.2"],
    demo: ["guide.signin.demo"],
    names: { getCode: "me.signin.getCode", demoCode: "me.signin.demoCode" },
  },
  profiles: {
    title: "me.profiles.title",
    line: "guide.profiles.line",
    steps: ["guide.profiles.1", "guide.profiles.2"],
    names: { signOut: "me.signOut" },
  },
  home: {
    title: "guide.home.title",
    line: "guide.home.line",
    steps: ["guide.home.1", "guide.home.2", "guide.home.3"],
    names: {
      taken: "me.home.taken",
      notTaken: "me.home.notTaken",
      notSure: "me.home.notSure",
      more: "me.tab.more",
    },
  },
  talk: {
    title: "me.tile.talk",
    line: "guide.talk.line",
    steps: ["guide.talk.1", "guide.talk.2", "guide.talk.3"],
    names: { askDoctor: "p2.talk.askDoctor", call: "p2.emergency.call" },
  },
  share: {
    title: "me.tile.share",
    line: "guide.share.line",
    steps: ["guide.share.1", "guide.share.2", "guide.share.3"],
    names: { stop: "p4share.stop" },
  },
  record: {
    title: "me.tile.record",
    line: "guide.record.line",
    steps: ["guide.record.1", "guide.record.2"],
    names: { upload: "me.tile.upload" },
  },
  visit: {
    title: "guide.visit.title",
    line: "guide.visit.line",
    steps: ["guide.visit.1", "guide.visit.2", "guide.visit.3"],
    names: { play: "me.visit.play", transcript: "me.visit.transcript", hide: "me.record.hide" },
  },
  upload: {
    title: "me.tile.upload",
    line: "guide.upload.line",
    steps: ["guide.upload.1", "guide.upload.2", "guide.upload.3"],
    names: { takePhoto: "p4sources.upload.takePhoto", choose: "p4sources.upload.choose" },
  },
  family: {
    title: "me.tile.family",
    line: "guide.family.line",
    steps: ["guide.family.1", "guide.family.2", "guide.family.3"],
    names: { add: "me.family.add", remove: "me.family.remove" },
  },
  nearby: {
    title: "me.tile.nearby",
    line: "guide.nearby.line",
    steps: ["guide.nearby.1", "guide.nearby.2", "guide.nearby.3"],
    names: { send: "p1.send" },
  },
  orders: {
    title: "p1.orders.title",
    line: "guide.orders.line",
    steps: ["guide.orders.1", "guide.orders.2"],
  },
  cover: {
    title: "me.tile.cover",
    line: "guide.cover.line",
    steps: ["guide.cover.1", "guide.cover.2", "guide.cover.3"],
    names: { talk: "p3.talk" },
  },
  settings: {
    title: "me.tile.settings",
    line: "guide.settings.line",
    steps: ["guide.settings.1", "guide.settings.2", "guide.settings.3"],
    names: { largeText: "me.settings.largeText", signOut: "me.signOut" },
  },
};

/** The screens that have a note (a test checks every one against the dictionaries). */
export const GUIDED: readonly string[] = Object.keys(NOTES);

/** A step's words with each button's name in bold, where the language puts it. */
function stepWords(text: string, names: Readonly<Record<string, string>>): (string | HTMLElement)[] {
  return text
    .split(/\{(\w+)\}/)
    .map((part, i) => (i % 2 === 1 ? h("b", {}, names[part] ?? part) : part))
    .filter((part) => part !== "");
}

/**
 * The guide beside the phone: on a laptop, to the left of the
 * phone, what the open screen is for and what to try, in the app's language. Hidden on a phone (components.css)
 * and on a screen with no note.
 */
export function renderGuide(el: HTMLElement, view: string, t: T, demo: boolean): void {
  const note = NOTES[view];
  el.hidden = !note;
  if (!note) return replace(el);
  const names = Object.fromEntries(Object.entries(note.names ?? {}).map(([k, key]) => [k, t(key)]));
  const steps = [...note.steps, ...(demo ? (note.demo ?? []) : [])];
  el.setAttribute("aria-label", t(LABEL));
  replace(
    el,
    h("p", { class: "eyebrow", "aria-hidden": "true" }, t(LABEL)),
    h("h2", {}, t(note.title)),
    h("p", { class: "stage-line" }, t(note.line)),
    h(
      "ol",
      { class: "stage-steps" },
      steps.map((s) => h("li", {}, h("span", {}, stepWords(t(s), names)))),
    ),
  );
}
