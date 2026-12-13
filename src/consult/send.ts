import QRCode from "qrcode";
import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { shareLink } from "../lib/share-link.ts";
import { toast } from "../lib/toast.ts";
import { canSpeak, speak } from "../voice/speak.ts";
import { normalizeMobile, sendLink, shareMessage } from "../../shared/clinical/share-message.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { AppConfig, Patient } from "../../shared/schemas/api.ts";
import type { Audit } from "./audit.ts";
import type { Store } from "./store.ts";

/**
 * The Send step: what the patient takes home once the note is confirmed. The take-home QR, the
 * instructions in her language (shown and spoken), the message for WhatsApp or SMS, and the printouts.
 */
export function createSend(deps: { cfg: AppConfig; store: Store; audit: Audit }) {
  const { cfg, store, audit } = deps;
  let qrDataUrl: string | null = null;

  async function loadDone(): Promise<void> {
    const s = store.get();
    const shareUrl = s.ui.shareUrl ?? (s.visit.shareCode ? shareLink(cfg, s.visit.shareCode) : null);
    if (shareUrl) {
      store.ui({ shareUrl });
      qrDataUrl = await QRCode.toDataURL(shareUrl, {
        margin: 1,
        width: 264,
        color: { dark: "#0f1e2a", light: "#ffffff" },
      });
    }
    // A failure shows in the instructions card with a Retry button; the message still goes out without it.
    await loadInstructions(s.patient.preferredLanguage).catch(() => undefined);
    refreshMessage();
  }

  function refreshMessage(): void {
    const s = store.get();
    store.ui({
      message: shareMessage({
        note: s.note,
        patientName: s.patient.name,
        clinic: cfg.clinic.name,
        doctor: cfg.doctor.name,
        date: new Date(s.visit.confirmedAt ?? Date.now()).toLocaleDateString("en-IN"),
        instructions: s.ui.instructions?.text ?? null,
        shareUrl: s.ui.shareUrl,
      }),
    });
  }

  async function sendToPatient(channel: "whatsapp" | "sms" | "copy", phoneRaw: string): Promise<void> {
    const s = store.get();
    if (!s.ui.message) refreshMessage();
    const msg = store.get().ui.message ?? "";
    const sent = () => audit("send_rx", { channel });
    // Never throws: on a plain-http network address there is no clipboard at all.
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(msg);
        return true;
      } catch {
        return false;
      }
    };
    const lang = languageName(s.patient.preferredLanguage);
    if (channel === "copy") {
      if (await copy()) {
        sent(); // a copied message is a sent one too
        store.ui({ sent: `Message in ${lang} copied. Paste it into any chat app.` });
      } else {
        toast("Could not copy. Select the message preview and copy it.", { tone: "warn" });
      }
      return;
    }
    const phone = normalizeMobile(phoneRaw);
    if (!phone) {
      toast("Enter the patient's 10-digit mobile number.", { tone: "warn" });
      document.getElementById("send-phone")?.focus();
      return;
    }
    if (phone !== s.patient.phone) {
      void api<Patient>("PATCH", `/patients/${s.patient.id}`, { phone })
        .then((patient) => store.set({ patient }))
        .catch(() => undefined);
    }
    sent();
    // Copied first, while this tab has focus: WhatsApp can open a chat without a long message, and
    // a computer may have no SMS app, so the doctor can paste it instead.
    const copied = await copy();
    const ios = isIos(navigator.userAgent, navigator.maxTouchPoints);
    const link = sendLink(channel, phone, msg, ios);
    if (channel === "whatsapp") {
      window.open(link, "_blank", "noopener");
      store.ui({
        sent: `WhatsApp is open for +91 ${phone} with the message in ${lang}. Tap Send there.${copied ? " If the message is cut short, paste it: it is copied." : ""}`,
      });
    } else {
      location.href = link;
      store.ui({
        sent: copied
          ? `The SMS app was asked to open for +91 ${phone}, with the message in ${lang}. If nothing opened, paste the copied message into any app.`
          : `The SMS app was asked to open for +91 ${phone}, with the message in ${lang}.`,
      });
    }
  }

  async function loadInstructions(lang: string): Promise<string> {
    const s = store.get();
    store.ui({ instructionsError: null });
    try {
      const r = await api<{ text: string }>(
        "POST",
        "/ai/instructions",
        { visitId: s.visit.id, language: lang },
        { timeoutMs: AI_TIMEOUT_MS },
      );
      store.ui({ instructions: { lang, text: r.text } });
      if (store.get().locked) refreshMessage();
      return r.text;
    } catch (err) {
      store.ui({
        instructionsError:
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not load the patient instructions.",
      });
      throw err;
    }
  }

  async function playInstructions(lang: string): Promise<void> {
    const s = store.get();
    const text = s.ui.instructions?.lang === lang ? s.ui.instructions.text : await loadInstructions(lang);
    audit("play_patient", { lang });
    if (!(await canSpeak(lang))) {
      toast(
        `No ${languageName(lang)} voice on this device. Show the text to the patient, or use the take-home QR on their phone.`,
        { tone: "warn", ms: 7000 },
      );
      return;
    }
    const r = await speak(text, lang, { rate: 0.9 });
    if (r.blocked)
      toast("The browser blocked sound on this page. Click anywhere on it once, then try again.", {
        tone: "warn",
        ms: 7000,
      });
  }

  function openPrint(doc: string): void {
    audit("print", { doc });
    window.open(`/print/?visit=${store.get().visit.id}&doc=${doc}`, "_blank", "noopener");
  }

  return {
    loadDone,
    loadInstructions,
    playInstructions,
    send: sendToPatient,
    print: openPrint,
    /** The take-home QR as an image, once the visit has a share link. */
    qr: (): string | null => qrDataUrl,
  };
}

export type Send = ReturnType<typeof createSend>;

/** iPhone, iPod, or an iPad (which says it is a Mac, but has touch): SMS links differ there. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iP(?:hone|ad|od)/.test(userAgent) || (userAgent.includes("Macintosh") && maxTouchPoints > 1);
}
