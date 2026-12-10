// Fails when a file in the repo looks like it contains an API key (C8, BUG-001).
// Scans tracked files plus new files that git would add (it respects .gitignore).
// Prints file, line and pattern name only — never the matched value.
//
//   npm run secrets:check
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "Google API key", re: /AIza[0-9A-Za-z_-]{35}/g },
  { name: "Speech provider key (sk_…)", re: /\bsk_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/g },
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  {
    name: "Key assigned in config",
    re: /\b(?:GEMINI_API_KEY|SPEECH_API_KEY|DEMO_ADMIN_CODE|[A-Z_]*SECRET[A-Z_]*)\s*[:=]\s*["']?[A-Za-z0-9_\-]{20,}/g,
  },
];

// SHA-256 of the speech key that was committed in Round 2 and must be revoked (BUG-001).
// Only the hash is stored, so this file is safe to publish.
export const REVOKED_KEY_SHA256 = new Set([
  "ec263774945398d8f3e5f4f2c7010711a5d1817ba753817124b43515eb718cc1",
]);

const TOKEN_RE = /[A-Za-z0-9_-]{30,64}/g;

export type Finding = { line: number; name: string };

export function findSecrets(text: string, revoked: Set<string> = REVOKED_KEY_SHA256): Finding[] {
  const found: Finding[] = [];
  const lineOf = (index: number) => text.slice(0, index).split("\n").length;
  for (const { name, re } of PATTERNS) {
    for (const m of text.matchAll(re)) found.push({ line: lineOf(m.index), name });
  }
  for (const m of text.matchAll(TOKEN_RE)) {
    const hash = createHash("sha256").update(m[0]).digest("hex");
    if (revoked.has(hash)) found.push({ line: lineOf(m.index), name: "Revoked speech key" });
  }
  return found;
}

function repoFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split("\0").filter(Boolean);
}

function main(): void {
  let bad = 0;
  let scanned = 0;
  for (const file of repoFiles()) {
    let buf: Buffer;
    try {
      buf = readFileSync(file);
    } catch {
      continue; // deleted in the working tree
    }
    if (buf.includes(0)) continue; // binary (PDF, fonts, images)
    scanned++;
    for (const f of findSecrets(buf.toString("utf8"))) {
      bad++;
      console.error(`${file}:${f.line}  ${f.name}`);
    }
  }
  if (bad) {
    console.error(
      `\n${bad} possible secret(s). Remove them, rotate the key, and keep keys in .env or host variables.`,
    );
    process.exit(1);
  }
  console.log(`secrets:check passed (${scanned} files scanned).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
