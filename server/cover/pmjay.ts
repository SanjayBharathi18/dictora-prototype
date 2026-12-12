import { ApiError, type Deps } from "../http.ts";
import { nowIso } from "../db/repos.ts";
import { istDay } from "../../shared/time/days.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { createAccounts } from "../platform/accounts.ts";
import { packages } from "./packages.ts";
import {
  coverAnswers,
  defaultHospitalId,
  findPlanned,
  procedureOptions,
  type CoverHospital,
  type CoverItem,
  type CoverVisit,
} from "../../shared/cover/pmjay-rules.ts";
import { itemLabel } from "../../shared/record/item-label.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { parseExtract } from "../../shared/schemas/record-extract.ts";
import { RecordItemKind } from "../../shared/schemas/platform.ts";
import {
  CaptureMethod,
  CoverScheme,
  HospitalPmjay,
  ReadMode,
  type CardInput,
  type CoverCard,
  type CoverResult,
  type CoverStart,
  type HospitalOption,
} from "../../shared/schemas/cover.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * P3's service (CH-13): her saved card, the hospitals and their PM-JAY data, the evidence in her record, and
 * the answer. The patient routes and `coverPanel` (the doctor, through CH-10) both call `answer`, so both read
 * the same thing; for a doctor, hidden visits and items are left out (C18).
 */

/** The fictional demo card (R2.2): only in demo mode, always labelled demo (C9). */
const DEMO_CARD = { scheme: "vay_vandana", last4: "4821" } as const;

type CoverRow = {
  patient_id: string;
  scheme: string;
  card_last4: string | null;
  name_on_card: string | null;
  method: string;
  read_mode: string;
  demo: number;
  by_account: string | null;
  confirm_method: string;
  confirmed_at: string;
};

type ItemRow = {
  id: string;
  kind: string;
  title: string;
  item_date: string | null;
  source: string;
  author: string | null;
  extract_json: string | null;
  extract_mode: string | null;
  hidden: number;
  created_at: string;
};

export type AnswerInput = {
  patientId: string;
  hospitalId: string | null;
  /** A procedure id or her words; null: the one her record plans. */
  asked: string | null;
  audience: "doctor" | "patient";
  lang: LangCode;
  /** The account reading (for "saved by you"); null for a doctor. */
  readerAccountId: string | null;
};

export function createCover(d: Deps) {
  const hospitals = createHospitals(d.db);
  const accounts = createAccounts(d.db);

  const patient = (patientId: string) => {
    const p = d.repos.patients.get(patientId);
    if (!p) throw new ApiError(404, "not_found", "Patient not found.", "Go back and open the profile again.");
    return p;
  };

  const toCard = (r: CoverRow, readerAccountId: string | null): CoverCard | null => {
    const scheme = CoverScheme.safeParse(r.scheme);
    const method = CaptureMethod.safeParse(r.method);
    const mode = ReadMode.safeParse(r.read_mode);
    if (!scheme.success || !method.success || !mode.success) return null;
    const access = r.by_account ? accounts.access(r.by_account, r.patient_id) : null;
    return {
      scheme: scheme.data,
      last4: r.card_last4,
      nameOnCard: r.name_on_card,
      method: method.data,
      mode: mode.data,
      demo: r.demo === 1,
      confirmMethod: r.confirm_method === "voice" ? "voice" : "tap",
      confirmedAt: r.confirmed_at,
      by: {
        role: access?.role ?? null,
        relation: access?.relation ?? null,
        you: readerAccountId !== null && r.by_account === readerAccountId,
      },
    };
  };

  const cover = {
    /** Her saved card, or null. */
    card(patientId: string, readerAccountId: string | null): CoverCard | null {
      const r = d.db.prepare("SELECT * FROM patient_cover WHERE patient_id = ?").get(patientId) as
        CoverRow | undefined;
      return r ? toCard(r, readerAccountId) : null;
    },

    /**
     * Saves her card after her yes (R2.4): one per patient, replacing the last. The demo card's values come from
     * here, not the client; it exists only in demo mode. Only the last 4 characters are ever stored.
     */
    saveCard(patientId: string, input: CardInput, byAccount: string): CoverCard {
      const p = patient(patientId);
      const demo = input.method === "demo_card";
      if (demo && !d.cfg.DEMO_MODE)
        throw new ApiError(
          404,
          "not_found",
          "There is no demo card here.",
          "Say which card she has, or tap it.",
        );
      const scheme = demo ? DEMO_CARD.scheme : input.scheme;
      const last4 = demo ? DEMO_CARD.last4 : scheme === "none" ? null : input.last4;
      const name = demo ? p.name : scheme === "none" ? null : input.nameOnCard;
      const mode =
        input.method === "demo_card"
          ? "demo"
          : input.method === "tap"
            ? "none"
            : input.method === "photo"
              ? "live"
              : input.mode === "live"
                ? "live"
                : "rules";
      const at = nowIso();
      d.db
        .prepare(
          `INSERT INTO patient_cover (patient_id, scheme, card_last4, name_on_card, method, read_mode, demo, by_account,
             confirm_method, confirmed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (patient_id) DO UPDATE SET scheme = excluded.scheme, card_last4 = excluded.card_last4,
             name_on_card = excluded.name_on_card, method = excluded.method, read_mode = excluded.read_mode,
             demo = excluded.demo, by_account = excluded.by_account, confirm_method = excluded.confirm_method,
             confirmed_at = excluded.confirmed_at, updated_at = excluded.updated_at`,
        )
        .run(
          patientId,
          scheme,
          last4,
          name,
          input.method,
          mode,
          demo ? 1 : 0,
          byAccount,
          input.confirm.method,
          at,
          at,
          at,
        );
      return cover.card(patientId, byAccount)!;
    },

    removeCard(patientId: string): boolean {
      return d.db.prepare("DELETE FROM patient_cover WHERE patient_id = ?").run(patientId).changes > 0;
    },

    /** The hospitals she can pick (all fictional, labelled demo). */
    hospitalOptions(): HospitalOption[] {
      return (
        d.db
          .prepare(
            "SELECT id, name, ownership, city, demo FROM hospital WHERE kind = 'hospital' ORDER BY name, id",
          )
          .all() as {
          id: string;
          name: string;
          ownership: "private" | "public";
          city: string | null;
          demo: number;
        }[]
      ).map((h) => ({ id: h.id, name: h.name, ownership: h.ownership, city: h.city, demo: h.demo === 1 }));
    },

    /** A hospital with its PM-JAY data parsed; data that doesn't fit reads as "not known". */
    hospital(id: string): CoverHospital | null {
      const h = hospitals.hospital(id);
      if (!h) return null;
      const pmjay = HospitalPmjay.safeParse(h.pmjay);
      return {
        id: h.id,
        name: h.name,
        ownership: h.ownership,
        demo: h.demo,
        pmjay: pmjay.success ? pmjay.data : { empanelled: [], pilotNoReferral: false, desk: null },
      };
    },

    /** Her confirmed visits, newest first, with their notes and labels. A doctor never gets a hidden one. */
    visits(patientId: string, lang: LangCode, audience: "doctor" | "patient"): CoverVisit[] {
      return d.repos.visits.confirmedFor(patientId).flatMap((v) => {
        if (audience === "doctor" && v.hidden) return [];
        const n = d.repos.notes.tryGet(v.id);
        if (!n) return [];
        const { hospital, doctor } = hospitals.forVisit(v);
        const meta = { doctor: doctor?.name, date: v.visitDate };
        return [
          {
            id: v.id,
            date: v.visitDate,
            hospitalId: v.hospitalId,
            hospitalName: hospital?.name ?? null,
            hospitalOwnership: hospital?.ownership ?? null,
            doctor: doctor?.name ?? null,
            label: sourceLabel("doctor_confirmed", meta, lang),
            labelEn: sourceLabel("doctor_confirmed", meta, "en-IN").text,
            note: n.note,
          },
        ];
      });
    },

    /** Her record items (uploads, ABHA records…), newest first. A doctor never gets a hidden one. */
    items(patientId: string, lang: LangCode, audience: "doctor" | "patient"): CoverItem[] {
      const rows = d.db
        .prepare(
          "SELECT id, kind, title, item_date, source, author, extract_json, extract_mode, hidden, created_at FROM record_item WHERE patient_id = ?",
        )
        .all(patientId) as ItemRow[];
      return rows
        .filter((r) => audience === "patient" || r.hidden !== 1)
        .sort((a, b) => (b.item_date ?? b.created_at).localeCompare(a.item_date ?? a.created_at))
        .flatMap((r) => {
          const kind = RecordItemKind.safeParse(r.kind);
          if (!kind.success) return [];
          const extract = parseExtract(r.extract_json);
          const item = {
            kind: kind.data,
            author: r.author,
            source: r.source,
            date: r.item_date,
            extractMode: r.extract_mode,
            extract,
          };
          return [
            {
              id: r.id,
              title: r.title,
              date: r.item_date,
              label: itemLabel(item, lang, audience),
              labelEn: itemLabel(item, "en-IN", audience).text,
              extract,
            },
          ];
        });
    },

    /** What the page needs first: hospitals, procedures, the planned one and its hospital, her card, her age. */
    start(patientId: string, lang: LangCode, readerAccountId: string): CoverStart {
      const p = patient(patientId);
      const planned = findPlanned(cover.visits(patientId, lang, "patient"), lang);
      const options = cover.hospitalOptions();
      const preferred = defaultHospitalId(planned);
      return {
        hospitals: options,
        procedures: procedureOptions(lang),
        planned,
        defaultHospitalId: preferred && options.some((h) => h.id === preferred) ? preferred : null,
        card: cover.card(patientId, readerAccountId),
        ageYears: p.ageYears,
        readCard: d.llm !== null,
        demoCard: d.cfg.DEMO_MODE ? { ...DEMO_CARD, nameOnCard: p.name } : null,
      };
    },

    /** The four answers for one procedure at one hospital (null: none picked). An unknown hospital reads as none. */
    answer(input: AnswerInput): CoverResult {
      const p = patient(input.patientId);
      return coverAnswers({
        lang: input.lang,
        audience: input.audience,
        today: istDay(),
        patient: { name: p.name, ageYears: p.ageYears, sex: p.sex },
        asked: input.asked,
        hospital: input.hospitalId ? cover.hospital(input.hospitalId) : null,
        card: cover.card(input.patientId, input.readerAccountId),
        visits: cover.visits(input.patientId, input.lang, input.audience),
        items: cover.items(input.patientId, input.lang, input.audience),
        packages: packages(d.db),
      });
    },
  };
  return cover;
}
