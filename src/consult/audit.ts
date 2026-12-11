import type { z } from "zod";
import { api } from "../lib/api.ts";
import type { AuditInput } from "../../shared/schemas/api.ts";
import type { Store } from "./store.ts";

/**
 * Logs what the doctor did on this visit to its audit trail: commands, edits, deletes, overrides, the
 * read-back, sends and prints. Fire and forget: the page never waits for it, and a failure is ignored.
 */
export function createAudit(store: Store) {
  return function audit(
    type: z.infer<typeof AuditInput>["type"],
    payload: Record<string, unknown> = {},
  ): void {
    void api("POST", `/visits/${store.get().visit.id}/audit`, { type, payload }).catch(() => undefined);
  };
}

export type Audit = ReturnType<typeof createAudit>;
