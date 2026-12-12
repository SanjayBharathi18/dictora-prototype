import type { Visit } from "../../shared/schemas/api.ts";

/**
 * A session's title: its chief complaint, else the state it is in. A visit that has not started yet is never
 * titled "No complaint recorded", which reads like a clinical finding (BUG-174).
 */
export function sessionTitle(complaint: string | null, status: Visit["status"]): string {
  if (complaint?.trim()) return complaint;
  switch (status) {
    case "waiting":
      return "Not started yet";
    case "in_consultation":
      return "Consultation in progress";
    case "no_show":
      return "Not seen";
    case "done":
      return "No complaint recorded";
  }
}
