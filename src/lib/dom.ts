import {
  createElement,
  Activity,
  AlertOctagon,
  AlertTriangle,
  ALargeSmall,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle,
  ClipboardList,
  Clock,
  FileText,
  FlaskConical,
  HeartPulse,
  History,
  Info,
  Keyboard,
  Languages,
  LoaderCircle,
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
  ShieldCheck,
  Square,
  Stethoscope,
  Syringe,
  Timer,
  Trash2,
  Undo2,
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
  calendar: CalendarClock,
  check: Check,
  checkCircle: CheckCircle,
  clipboard: ClipboardList,
  clock: Clock,
  file: FileText,
  flask: FlaskConical,
  heart: HeartPulse,
  history: History,
  info: Info,
  keyboard: Keyboard,
  languages: Languages,
  loader: LoaderCircle,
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
  shield: ShieldCheck,
  stop: Square,
  stethoscope: Stethoscope,
  syringe: Syringe,
  timer: Timer,
  trash: Trash2,
  undo: Undo2,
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

export function append(el: Element, children: (Child | Child[])[]): void {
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

export function replace(el: Element, ...children: (Child | Child[])[]): void {
  el.replaceChildren();
  append(el, children);
}

export function param(name: string): string | null {
  return new URLSearchParams(location.search).get(name);
}
