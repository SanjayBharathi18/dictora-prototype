---
title: Role flows
purpose: The user flow for each of the three roles (patient, doctor, pharmacy), what each can and cannot see, and where the prototype lives.
read-when: Before changing any role's screens, or wiring the prototype to the real app.
owns: role boundaries, per-role screen map, the order flow between roles
---

# Role flows (CH-18 prototype)

The app starts by asking **who is using it**. Each role then lives in its own shell: its own header, its own
links, its own screens. A route that belongs to another role sends you back to the picker, so roles never overlap.

**Prototype:** `npm run dev:web`, then open `/flows/`. It uses mock data (the Meenakshi / Dr Vikram Shetty cast
from [demo.md](demo.md)) and no server. Code: `src/flows/` (`main.ts` router and role guard, one file per role,
`data.ts` mock data, `store.ts` the chosen role and the orders the roles share).

## The three roles at a glance

| | Patient | Doctor | Pharmacy |
|---|---|---|---|
| Who | Meenakshi (or family) | Dr Vikram Shetty | Counter staff at one pharmacy |
| Sees | Only her own record | Their patients and sessions | Only the orders sent to this counter |
| Can do | Read visits, find pharmacies, send and follow an order | Open a patient, read sessions, run a new session, confirm a prescription | Accept or decline, flag missing items, mark ready and collected |
| Never sees | Other patients, the doctor's tools | Pharmacy stock and the pharmacy board | Diagnosis, history, other visits, other patients |

## Patient flow

```
Role picker → Home
  ├─ My records (session history, newest first)
  │    └─ Visit ── tabs: Summary │ Details │ Prescription
  │                    └─ "Find medicines nearby"
  ├─ Pharmacies near me (for a chosen prescription)
  │    └─ Pharmacy card: which medicines are in stock, price, call
  │         └─ "Send my order here"  ──►  Order status
  └─ My orders ── Order: Sent → Accepted → Ready to collect → Collected
                   (a missing medicine or a decline is shown with "ask your doctor")
```

## Doctor flow

```
Role picker → Patients list (search by name or phone)
  ├─ Patient ── allergies and conditions, then Sessions (newest first)
  │    └─ Session ── tabs: Summary │ Full record │ Prescription
  │         └─ Prescription page (print) ── shows where the patient sent it
  ├─ Today's queue ── Start session / Open record
  └─ New session (stepper)
       Consent → Talk → Review (AI draft) → Read back each medicine → Confirm
```

## Pharmacy flow

```
Role picker → Orders board: New │ Preparing │ Ready │ Done
  └─ Order ── first name, age, allergy warning, the medicines
       ├─ tick "Not in stock" per medicine (tell the patient; never swap a medicine)
       ├─ New → Accept (or Decline with a reason) 
       ├─ Preparing → Mark ready to collect
       └─ Ready → Mark collected
  └─ Stock ── what this counter has today
```

## How the roles connect

One thread joins them: the **prescription**. The doctor confirms it, the patient reads it and sends it to a
pharmacy, the pharmacy fills it, and the doctor can see where it went.

```
Doctor confirms Rx ──► Patient sees it ──► Patient sends order ──► Pharmacy fills it
        ▲                                                              │
        └────────── doctor sees "sent to X · Ready" ◄──────────────────┘
```

## Rules the screens keep

- Doctor is the author: AI text is marked "AI draft" until the doctor confirms. Every medicine is read back.
- The pharmacy never gets the diagnosis, and it never offers a substitute: a missing medicine goes back to the
  patient, who asks the doctor.
- "Doctor-verified record. AI-assisted transcription." shows on every clinical screen.
- Stock and prices are demo values and are labelled so.

## Where it lives in the real app

The picker is the start page (`/`, `src/start/`). The role is kept in the browser (`src/lib/role.ts`); each role's
pages check it, so one role's screens never show in another's.

| Role | Real screens | API |
|---|---|---|
| Doctor | `/doctor/` queue · `/patients/` (list → patient → session with Summary / Full record / Prescription) · `/consult/` · `/record/` | `GET /api/doctor/patients`, `GET /api/doctor/patients/:id`, `GET /api/visits/:id`, `GET /api/doctor/visits/:id/orders` |
| Patient | `/me/` (records, visit, nearby pharmacies with **Send my order here**, **My orders**) | `POST/GET /api/me/patients/:pid/orders` |
| Pharmacy | `/pharmacy/` (orders from patients, then walk-in prescriptions) | `GET /api/pharmacy/orders`, `POST /api/pharmacy/orders/:id` |

Orders live in the `rx_order` table (feature migration `orders`). A hospital sees only its own patients and visits.
The pharmacy gets first name, age, allergies and the medicines, never the diagnosis. An order moves forward only
(new → accepted → ready → collected, or declined); a medicine the pharmacy lacks is ticked and sent back to the patient.

The mock-data prototype is still at `/flows/` for reference.

Not built yet: a login per role (the pharmacy counter and the demo doctor sign-in are open in the demo), pharmacy
identity (the board shows every pharmacy's orders), notifications, and the nursing board (it sits in the doctor's menu).

## Open questions for the review

1. Does a patient send an order to one pharmacy (as built) or to several at once?
2. Should the hospital's own pharmacy get the order by default?
3. Is nursing a fourth role, or part of the doctor's shell?
4. How does a counter sign in, so it sees only its own pharmacy's orders?
