import type { Vitals } from "../../../shared/schemas/note.ts";

const VITALS: {
  key: keyof Vitals | "bp" | "temp";
  label: string;
  unit: string;
}[] = [
  { key: "bp", label: "BP", unit: "mmHg" },
  { key: "pulse", label: "Pulse", unit: "/min" },
  { key: "temp", label: "Temp", unit: "" },
  { key: "spo2", label: "SpO2", unit: "%" },
  { key: "respRate", label: "RR", unit: "/min" },
  { key: "weightKg", label: "Weight", unit: "kg" },
  { key: "sugarMgDl", label: "Sugar", unit: "mg/dL" },
];

function vitalsValue(v: Vitals, key: string): string | null {
  if (key === "bp") return v.bpSystolic != null ? `${v.bpSystolic}/${v.bpDiastolic ?? "—"}` : null;
  if (key === "temp") return v.tempValue != null ? `${v.tempValue} °${v.tempUnit ?? "F"}` : null;
  const x = (v as Record<string, unknown>)[key];
  return x == null ? null : String(x);
}

/** The vitals as the Diagnosis step and the record summary show them, in a fixed order; unsaid ones left out. */
export function vitalsParts(v: Vitals): string[] {
  return VITALS.map((x) => [x, vitalsValue(v, x.key)] as const)
    .filter(([, val]) => val)
    .map(([x, val]) => `${x.label} ${val}${x.key !== "temp" && x.unit ? ` ${x.unit}` : ""}`);
}
