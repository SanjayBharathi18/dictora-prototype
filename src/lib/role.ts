import { getPref, setPref } from "./prefs.ts";

/**
 * The role the app was opened as (CH-18). The start page sets it; each role's pages check it so one role's
 * screens and links never show in another's. Pages open by a direct link take the role they belong to.
 */
export type Role = "patient" | "doctor" | "pharmacy";

export const ROLE_HOME: Record<Role, string> = {
  patient: "/me/",
  doctor: "/doctor/",
  pharmacy: "/pharmacy/",
};

export function getRole(): Role | null {
  const v = getPref("role", "");
  return v === "patient" || v === "doctor" || v === "pharmacy" ? v : null;
}

export function setRole(role: Role | null): void {
  setPref("role", role ?? "");
}

/** A page of `role` opened while another role is chosen goes back to the start page; with none chosen it takes `role`. */
export function enterRole(role: Role): boolean {
  const current = getRole();
  if (current && current !== role) {
    location.replace("/");
    return false;
  }
  setRole(role);
  return true;
}
