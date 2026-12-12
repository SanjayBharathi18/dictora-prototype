type Level = "info" | "warn" | "error";

const RANK: Record<Level, number> = { info: 0, warn: 1, error: 2 };
let threshold = RANK.info;

/**
 * LOG_LEVEL: "warn" (or "warning") drops info lines, "error" keeps errors only. Anything else,
 * "debug" included, logs everything (BUG-081 g). Trimmed and case-insensitive, like other env values.
 */
export function setLogLevel(value: string | undefined): void {
  const v = (value ?? "").trim().toLowerCase();
  threshold = v === "error" ? RANK.error : v === "warn" || v === "warning" ? RANK.warn : RANK.info;
}

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  if (RANK[level] < threshold) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}
