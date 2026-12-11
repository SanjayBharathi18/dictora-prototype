import { test } from "node:test";
import assert from "node:assert/strict";
import { keyAction } from "./shortcuts.ts";

const key = (k: string, mods: { alt?: boolean; ctrl?: boolean; meta?: boolean } = {}) => ({
  key: k,
  altKey: mods.alt ?? false,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
});

test("the consult keys: F2 mic, Alt+arrows next and back, Ctrl or Cmd+Enter confirm, Esc stops", () => {
  assert.equal(keyAction(key("F2"), true), "mic");
  assert.equal(keyAction(key("ArrowRight", { alt: true }), false), "next");
  assert.equal(keyAction(key("ArrowLeft", { alt: true }), false), "back");
  assert.equal(keyAction(key("ArrowRight"), false), null);
  assert.equal(keyAction(key("Enter", { ctrl: true }), true), "confirm");
  assert.equal(keyAction(key("Enter", { meta: true }), false), "confirm");
  assert.equal(keyAction(key("Enter"), false), null);
  assert.equal(keyAction(key("Escape"), true), "stop");
  assert.equal(keyAction(key("Shift"), false), "patient-speaks");
});

test("Ctrl+Z undoes a note change only outside a text field, where it belongs to the field", () => {
  assert.equal(keyAction(key("z", { ctrl: true }), false), "undo");
  assert.equal(keyAction(key("Z", { meta: true }), false), "undo");
  assert.equal(keyAction(key("z", { ctrl: true }), true), null);
  assert.equal(keyAction(key("z"), false), null);
});
