/**
 * The role the app was opened as. The start page sets it; each role's pages check it so one role's
 * screens and links never show in another's. Each tab keeps its own role, so a patient tab and a
 * doctor tab can share one browser. Nothing is remembered beyond the tab (the start page no longer
 * offers the role used last). A tab with no role yet takes the role of the page it opens, so a link opened in a
 * new tab works.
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

/** This tab's role. */
export function getRole(): Role | null {
  return tabRole();
}

export function setRole(role: Role | null): void {
  try {
    if (role) sessionStorage.setItem(TAB_KEY, role);
    else sessionStorage.removeItem(TAB_KEY);
  } catch {
    /* storage unavailable: the role lasts for this page only */
  }
  try {
    // Before, the browser also kept the last role, under the same name, for "Continue as": cleared here.
    localStorage.removeItem(TAB_KEY);
  } catch {
    /* storage unavailable: nothing was kept */
  }
}

/**
 * A page of `role` opened in a tab of another role goes back to the start page; a tab with none takes `role`. Back
 * or Forward to the page out of the browser's memory makes the tab that role again, so its links keep working after
 * a role was chosen elsewhere in the tab.
 */
export function enterRole(role: Role): boolean {
  const current = tabRole();
  if (current && current !== role) {
    location.replace("/");
    return false;
  }
  setRole(role);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) setRole(role);
  });
  return true;
}
