import {
  createElement,
  Activity,
  AlertOctagon,
  AlertTriangle,
  ALargeSmall,
  ArrowLeft,
  ArrowRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle,
  ClipboardList,
  Clock,
  FileText,
  FlaskConical,
  HeartPulse,
  HeartHandshake,
  History,
  House,
  Info,
  Keyboard,
  Languages,
  LoaderCircle,
  LogOut,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Pencil,
  Pill,
  Play,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Square,
  Stethoscope,
  Syringe,
  Timer,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide";

const ICONS = {
  activity: Activity,
  octagon: AlertOctagon,
  alert: AlertTriangle,
  text: ALargeSmall,
  left: ArrowLeft,
  right: ArrowRight,
  /** Stop sharing: a square (`stop`) reads as an empty checkbox there (BUG-187). */
  ban: Ban,
  calendar: CalendarClock,
  check: Check,
  checkCircle: CheckCircle,
  clipboard: ClipboardList,
  clock: Clock,
  file: FileText,
  flask: FlaskConical,
  heart: HeartPulse,
  handshake: HeartHandshake,
  history: History,
  house: House,
  info: Info,
  keyboard: Keyboard,
  languages: Languages,
  loader: LoaderCircle,
  logOut: LogOut,
  mapPin: MapPin,
  message: MessageCircle,
  mic: Mic,
  micOff: MicOff,
  pencil: Pencil,
  pill: Pill,
  play: Play,
  plus: Plus,
  printer: Printer,
  qr: QrCode,
  reset: RotateCcw,
  send: Send,
  settings: Settings,
  share: Share2,
  shield: ShieldCheck,
  /** Stops a microphone or a recording. */
  stop: Square,
  stethoscope: Stethoscope,
  syringe: Syringe,
  timer: Timer,
  trash: Trash2,
  undo: Undo2,
  upload: Upload,
  userPlus: UserPlus,
  users: Users,
  volume: Volume2,
  mute: VolumeX,
  x: X,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGElement {
  const el = createElement(ICONS[name]);
  el.classList.add("icon");
  el.setAttribute("aria-hidden", "true");
  return el;
}

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el: Element, children: (Child | Child[])[]): void {
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(typeof c === "string" || typeof c === "number" ? String(c) : c);
  }
}

export function $(sel: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`Missing element ${sel}`);
  return el;
}

const FOCUSABLE = "button, input, select, textarea, a[href], summary, [tabindex]";

/** What identifies a control across re-renders: its id, or its kind, label, text and row. */
function focusKey(el: Element): string {
  if (el.id) return `#${el.id}`;
  const row = el.closest("[data-rx], [data-item], [data-id]");
  const rowId =
    row?.getAttribute("data-rx") ?? row?.getAttribute("data-item") ?? row?.getAttribute("data-id") ?? "";
  const label = el.getAttribute("aria-label") ?? "";
  return [
    el.tagName,
    el.getAttribute("name") ?? "",
    label,
    (el.textContent ?? "").trim().slice(0, 60),
    rowId,
  ].join("|");
}

/**
 * Re-renders `el`. A control inside it that had keyboard focus gets it back in the new content, with
 * its caret, so a keyboard user is not thrown back to the top of the page (BUG-058).
 */
export function replace(el: Element, ...children: (Child | Child[])[]): void {
  const active = document.activeElement;
  const had = active && active !== document.body && el.contains(active) ? active : null;
  let key = "";
  let nth = 0;
  let caret: [number, number] | null = null;
  if (had) {
    key = focusKey(had);
    nth = [...el.querySelectorAll(FOCUSABLE)].filter((x) => focusKey(x) === key).indexOf(had);
    if (had instanceof HTMLInputElement || had instanceof HTMLTextAreaElement)
      caret = [had.selectionStart ?? 0, had.selectionEnd ?? 0];
  }
  el.replaceChildren();
  append(el, children);
  if (!had) return;
  const same = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => focusKey(x) === key);
  const next = same[nth] ?? same[0];
  if (!next) return;
  next.focus({ preventScroll: true });
  if (caret && (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement)) {
    const len = next.value.length;
    try {
      next.setSelectionRange(Math.min(caret[0], len), Math.min(caret[1], len));
    } catch {
      /* this input type has no caret */
    }
  }
}

export function param(name: string): string | null {
  return new URLSearchParams(location.search).get(name);
}
