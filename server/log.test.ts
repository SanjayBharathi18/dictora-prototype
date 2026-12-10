import { test } from "node:test";
import assert from "node:assert/strict";
import { log, setLogLevel } from "./log.ts";

/** Runs `fn` with console.log/error captured; returns the `msg` of every line written. */
function captured(fn: () => void): string[] {
  const lines: string[] = [];
  const out = console.log;
  const err = console.error;
  console.log = (line: string) => lines.push(JSON.parse(line).msg);
  console.error = (line: string) => lines.push(JSON.parse(line).msg);
  try {
    fn();
  } finally {
    console.log = out;
    console.error = err;
  }
  return lines;
}

const all = () => {
  log("info", "i");
  log("warn", "w");
  log("error", "e");
};

test("BUG-081 (g): LOG_LEVEL decides which lines are written", () => {
  try {
    setLogLevel("warn");
    assert.deepEqual(captured(all), ["w", "e"]);
    setLogLevel("error");
    assert.deepEqual(captured(all), ["e"]);
    setLogLevel(" WARN ");
    assert.deepEqual(captured(all), ["w", "e"], "trimmed and case-insensitive, like the other env values");
    setLogLevel("info");
    assert.deepEqual(captured(all), ["i", "w", "e"]);
    for (const other of ["", "debug", "verbose", undefined]) {
      setLogLevel(other);
      assert.deepEqual(captured(all), ["i", "w", "e"], `"${other}" logs everything`);
    }
  } finally {
    setLogLevel("info");
  }
});
