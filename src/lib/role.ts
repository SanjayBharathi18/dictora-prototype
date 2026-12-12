import { getPref, setPref } from "./prefs.ts";

/**
 * The role the app was opened as (CH-18). The start page sets it; each role's pages check it so one role's
 * screens and links never show in another's. Each tab keeps its own role (BUG-132), so a patient tab and a
 * doctor tab can share one browser; the role last chosen in the browser only marks "Continue as" on the start
 * page. A tab with no role yet takes the role of the page it opens, so a link opened in a new tab works.
 */
export type Role = "patient" | "doctor" | "pharmacy";

export const ROLE_HOME: Record<Role, string> = {
  patient: "/me/",
  doctor: "/doctor/",
  pharmacy: "/pharmacy/",
};

const TAB_KEY = "dictora:role";

function asRole(v: string | null): Role | null {
  return v === "patient" || v === "doctor" || v === "pharmacy" ? v : null;
}

function tabRole(): Role | null {
  try {
    return asRole(sessionStorage.getItem(TAB_KEY));
  } catch {
    return null;
  }
}

/** This tab's role, else the one last chosen in this browser. */
export function getRole(): Role | null {
  return tabRole() ?? asRole(getPref("role", ""));
}

export function setRole(role: Role | null): void {
  try {
    if (role) sessionStorage.setItem(TAB_KEY, role);
    else sessionStorage.removeItem(TAB_KEY);
  } catch {
    /* storage unavailable: the role lasts for this page only */
  }
  setPref("role", role ?? "");
}

/** A page of `role` opened in a tab of another role goes back to the start page; a tab with none takes `role`. */
export function enterRole(role: Role): boolean {
  const current = tabRole();
  if (current && current !== role) {
    location.replace("/");
    return false;
  }
  setRole(role);
  return true;
}
