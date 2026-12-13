import { z } from "zod";
import type { RxItem } from "./note.ts";

/**
 * A patient sends a confirmed prescription to a pharmacy; the pharmacy fills it.
 * The pharmacy sees what filling needs (first name, age and sex, the medicines, who prescribed them and when)
 * and never the diagnosis or the allergies: the doctor checked those before confirming.
 */
export const OrderStatus = z.enum(["new", "accepted", "ready", "collected", "declined"]);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const OrderStatusLabel: Record<OrderStatus, string> = {
  new: "Sent",
  accepted: "Accepted",
  ready: "Ready to collect",
  collected: "Collected",
  declined: "Declined",
};

export const CreateOrderInput = z.object({
  visitId: z.string().trim().min(1).max(100),
  pharmacyId: z.string().trim().min(1).max(100),
  pharmacyName: z.string().trim().min(1).max(120),
});
export type CreateOrderInput = z.infer<typeof CreateOrderInput>;

/** What the pharmacy may change: the next status, which medicines it does not have, and a note to the patient. */
export const UpdateOrderInput = z
  .object({
    status: OrderStatus.exclude(["new"]).optional(),
    missing: z.array(z.string().max(100)).max(40).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.status !== undefined || v.missing !== undefined || v.note !== undefined, {
    message: "Nothing to change.",
  });
export type UpdateOrderInput = z.infer<typeof UpdateOrderInput>;

type OrderBase = {
  id: string;
  visitId: string;
  pharmacyId: string;
  pharmacyName: string;
  status: OrderStatus;
  /** Ids of the prescription rows the pharmacy does not have. */
  missing: string[];
  note: string;
  createdAt: string;
  updatedAt: string;
};

/** What the pharmacy counter sees. */
export type PharmacyOrder = OrderBase & {
  patient: { firstName: string; ageYears: number | null; sex: "M" | "F" | "O" | null };
  /** Who prescribed the medicines, and when (the confirm time, else the visit's day): a counter checks both. */
  doctorName: string | null;
  prescribedAt: string | null;
  rx: RxItem[];
};

/** What the patient and the doctor see: the order and who has it. */
export type PatientOrder = OrderBase & { missingNames: string[] };
