/**
 * Mock data for the role-flow prototype (CH-18). Fictional people, same cast as docs/demo.md.
 * Nothing here comes from the server: the prototype is for reviewing the screens and the order of steps.
 */

export type Medicine = {
  id: string;
  name: string;
  strength: string;
  form: string;
  dose: string;
  days: number;
};

export type Visit = {
  id: string;
  patientId: string;
  date: string;
  complaint: string;
  diagnosis: string;
  summary: string;
  history: string;
  vitals: string;
  findings: string;
  plan: string;
  rx: Medicine[];
};

export type Patient = {
  id: string;
  name: string;
  age: number;
  sex: "M" | "F";
  language: string;
  phone: string;
  conditions: string[];
  allergies: string[];
  inQueueToday: boolean;
};

export type Pharmacy = {
  id: string;
  name: string;
  area: string;
  km: number;
  phone: string;
  /** Medicine ids this pharmacy has in demo stock. */
  has: string[];
  price: Record<string, number>;
};

export const DOCTOR = { name: "Dr Vikram Shetty", hospital: "Banyan Tree Orthopaedic Hospital, Jayanagar" };
export const ME = "p-meenakshi";
export const MY_PHARMACY = "ph-apollo";

export const PATIENTS: Patient[] = [
  {
    id: "p-meenakshi",
    name: "Meenakshi Sundaram",
    age: 72,
    sex: "F",
    language: "Tamil",
    phone: "90000 00021",
    conditions: ["Type 2 diabetes", "Hypertension"],
    allergies: ["Sulfa"],
    inQueueToday: true,
  },
  {
    id: "p-ramesh",
    name: "Ramesh Kumar",
    age: 45,
    sex: "M",
    language: "Hindi",
    phone: "98450 12345",
    conditions: ["Lower back pain"],
    allergies: [],
    inQueueToday: true,
  },
  {
    id: "p-lakshmi",
    name: "Lakshmi Devi",
    age: 58,
    sex: "F",
    language: "Kannada",
    phone: "98860 44120",
    conditions: ["Osteoarthritis (knees)"],
    allergies: ["Penicillin"],
    inQueueToday: false,
  },
  {
    id: "p-arjun",
    name: "Arjun Nair",
    age: 34,
    sex: "M",
    language: "Malayalam",
    phone: "99000 31877",
    conditions: [],
    allergies: [],
    inQueueToday: false,
  },
];

const M = {
  pcm: { id: "m-pcm", name: "Paracetamol", strength: "650 mg", form: "Tablet" },
  aceclo: { id: "m-aceclo", name: "Aceclofenac", strength: "100 mg", form: "Tablet" },
  panto: { id: "m-panto", name: "Pantoprazole", strength: "40 mg", form: "Tablet" },
  calcium: { id: "m-calcium", name: "Calcium + Vitamin D3", strength: "500 mg", form: "Tablet" },
  diclo: { id: "m-diclo", name: "Diclofenac gel", strength: "1%", form: "Gel" },
  metformin: { id: "m-metformin", name: "Metformin", strength: "500 mg", form: "Tablet" },
  amlo: { id: "m-amlo", name: "Amlodipine", strength: "5 mg", form: "Tablet" },
  musc: { id: "m-musc", name: "Thiocolchicoside", strength: "4 mg", form: "Capsule" },
} as const;

const rx = (m: { id: string; name: string; strength: string; form: string }, dose: string, days: number) => ({
  ...m,
  dose,
  days,
});

const VISITS: Visit[] = [
  {
    id: "v-501",
    patientId: "p-meenakshi",
    date: "2026-12-09",
    complaint: "Right knee pain on climbing stairs, 3 weeks",
    diagnosis: "Osteoarthritis, right knee",
    summary:
      "Knee pain from wear in the joint. Pain medicine for a week, gel for the knee, exercises, review in 2 weeks.",
    history:
      "Pain for 3 weeks, worse on stairs and in the morning. No fall. Known diabetes and BP on regular tablets.",
    vitals: "BP 138/86 · Pulse 78 · Weight 68 kg · Sugar (random) 142",
    findings: "Right knee: mild swelling, crepitus, pain on full flexion. Left knee normal.",
    plan: "Medicines for 7 days. Knee strengthening exercises. Avoid squatting. X-ray of both knees. Review in 2 weeks.",
    rx: [
      rx(M.pcm, "1 tablet · morning-night · after food", 5),
      rx(M.aceclo, "1 tablet · night · after food", 7),
      rx(M.panto, "1 tablet · morning · before food", 7),
      rx(M.diclo, "Apply thinly · twice a day", 10),
    ],
  },
  {
    id: "v-482",
    patientId: "p-meenakshi",
    date: "2026-10-21",
    complaint: "Routine BP and sugar review",
    diagnosis: "Hypertension and type 2 diabetes, stable",
    summary: "BP and sugar are under control. Continue the same tablets. Repeat blood tests in 3 months.",
    history: "No headache, no giddiness. Taking tablets daily. Diet mostly followed.",
    vitals: "BP 130/80 · Pulse 74 · Weight 69 kg · Fasting sugar 118",
    findings: "No pedal oedema. Heart and lungs normal.",
    plan: "Continue medicines. HbA1c and kidney tests in 3 months.",
    rx: [rx(M.metformin, "1 tablet · morning-night · after food", 30), rx(M.amlo, "1 tablet · morning", 30)],
  },
  {
    id: "v-455",
    patientId: "p-meenakshi",
    date: "2026-07-02",
    complaint: "Lower back stiffness",
    diagnosis: "Muscle strain, lumbar",
    summary: "Back strain from lifting. Short course of muscle relaxant, rest and warm compress.",
    history: "Pain after lifting a water can, 4 days. No leg weakness, no numbness.",
    vitals: "BP 134/84 · Pulse 80",
    findings: "Paraspinal spasm. Straight leg raise normal.",
    plan: "Rest 3 days, warm compress, avoid lifting. Review if pain stays beyond 2 weeks.",
    rx: [
      rx(M.musc, "1 capsule · night · after food", 5),
      rx(M.pcm, "1 tablet · when needed · max 3 a day", 5),
    ],
  },
  {
    id: "v-490",
    patientId: "p-ramesh",
    date: "2026-12-11",
    complaint: "Lower back pain for 2 weeks",
    diagnosis: "Mechanical low back pain",
    summary: "Back pain from posture and strain. Pain medicine and physiotherapy exercises.",
    history: "Desk job, long sitting hours. No leg pain.",
    vitals: "BP 124/80 · Pulse 72 · Weight 82 kg",
    findings: "Mild lumbar tenderness. Neurology normal.",
    plan: "Physiotherapy, sitting posture advice, review in 3 weeks.",
    rx: [
      rx(M.aceclo, "1 tablet · morning-night · after food", 5),
      rx(M.panto, "1 tablet · morning · before food", 5),
    ],
  },
  {
    id: "v-471",
    patientId: "p-lakshmi",
    date: "2026-11-18",
    complaint: "Both knees painful, worse in the evening",
    diagnosis: "Osteoarthritis, both knees",
    summary: "Joint wear in both knees. Calcium, gel and exercises. Injection discussed for later.",
    history: "Pain for 2 years, slowly worse. Allergic to penicillin.",
    vitals: "BP 128/82 · Weight 74 kg",
    findings: "Bilateral crepitus, no effusion.",
    plan: "Calcium, gel, quadriceps exercises, weight reduction. Review in 6 weeks.",
    rx: [rx(M.calcium, "1 tablet · morning · after food", 30), rx(M.diclo, "Apply thinly · twice a day", 14)],
  },
];

export const PHARMACIES: Pharmacy[] = [
  {
    id: "ph-apollo",
    name: "Apollo Pharmacy",
    area: "Jayanagar 4th Block",
    km: 0.8,
    phone: "080 4000 1122",
    has: ["m-pcm", "m-aceclo", "m-panto", "m-diclo", "m-metformin", "m-amlo", "m-calcium"],
    price: {
      "m-pcm": 32,
      "m-aceclo": 58,
      "m-panto": 96,
      "m-diclo": 88,
      "m-metformin": 22,
      "m-amlo": 28,
      "m-calcium": 120,
    },
  },
  {
    id: "ph-medplus",
    name: "MedPlus",
    area: "Jayanagar 9th Block",
    km: 1.4,
    phone: "080 4000 3344",
    has: ["m-pcm", "m-aceclo", "m-panto", "m-metformin", "m-amlo", "m-musc"],
    price: { "m-pcm": 30, "m-aceclo": 55, "m-panto": 92, "m-metformin": 20, "m-amlo": 26, "m-musc": 110 },
  },
  {
    id: "ph-janaushadhi",
    name: "Jan Aushadhi Kendra",
    area: "Jayanagar 3rd Block",
    km: 1.9,
    phone: "080 4000 5566",
    has: ["m-pcm", "m-panto", "m-metformin", "m-amlo"],
    price: { "m-pcm": 12, "m-panto": 28, "m-metformin": 9, "m-amlo": 10 },
  },
  {
    id: "ph-banyan",
    name: "Banyan Tree Hospital Pharmacy",
    area: "Jayanagar (inside the hospital)",
    km: 0.3,
    phone: "080 4000 7788",
    has: ["m-pcm", "m-aceclo", "m-panto", "m-diclo", "m-calcium", "m-musc", "m-metformin", "m-amlo"],
    price: {
      "m-pcm": 34,
      "m-aceclo": 60,
      "m-panto": 98,
      "m-diclo": 90,
      "m-calcium": 124,
      "m-musc": 112,
      "m-metformin": 24,
      "m-amlo": 30,
    },
  },
];

export type OrderStatus = "new" | "accepted" | "ready" | "collected" | "declined";

export type Order = {
  id: string;
  visitId: string;
  pharmacyId: string;
  placedAt: string;
  status: OrderStatus;
  /** Medicine ids the pharmacist marked as not available at the counter. */
  missing: string[];
  note: string;
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Sent",
  accepted: "Accepted",
  ready: "Ready to collect",
  collected: "Collected",
  declined: "Declined",
};

export const patientOf = (id: string): Patient => PATIENTS.find((p) => p.id === id) ?? PATIENTS[0]!;
export const visitOf = (id: string): Visit | undefined => VISITS.find((v) => v.id === id);
export const visitsOf = (patientId: string): Visit[] =>
  VISITS.filter((v) => v.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date));
export const pharmacyOf = (id: string): Pharmacy => PHARMACIES.find((p) => p.id === id) ?? PHARMACIES[0]!;
