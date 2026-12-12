import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCss } from "./css-check.ts";

const lines = (css: string) => checkCss(css).map((f) => [f.line, f.property, f.reason]);

test("flags raw colours in declarations and reports the line", () => {
  const css = `.a {\n  color: #fff;\n  background: rgb(15 30 42 / 0.45);\n}\n.b { border: 1px solid white; fill: oklch(60% 0.1 200) }\n`;
  assert.deepEqual(lines(css), [
    [2, "color", "raw colour (hex)"],
    [3, "background", "raw colour (colour function)"],
    [5, "border", "raw colour (white)"],
    [5, "fill", "raw colour (colour function)"],
  ]);
});

test("allows tokens, transparent, currentColor and colour-free values", () => {
  const css = `.a { color: var(--c-on-fill); border-color: var(--c-primary) transparent; fill: currentColor; }
.b { background: color-mix(in srgb, var(--c-ai) 20%, var(--c-surface)); white-space: nowrap; }`;
  assert.deepEqual(lines(css), []);
});

test("does not mistake selectors, class names, token names, strings or url targets for colours", () => {
  const css = `.flag.red, tr.flag-red > td, a:hover:not(.white) { color: var(--c-red); }
.x { content: "white #fff"; mask: url(#abc); grid-template-areas: "red blue"; animation: fade-white 1s; }`;
  assert.deepEqual(lines(css), []);
});

test("skips comments but keeps line numbers right", () => {
  const css = `/* color: #fff;\n   still a comment */\n.a {\n  color: black;\n}`;
  assert.deepEqual(lines(css), [[4, "color", "raw colour (black)"]]);
});

test("a semicolon inside url() or a string does not end the declaration", () => {
  const css = `.a { background: url(data:image/svg+xml;utf8,x) no-repeat; content: "a;b"; color: #000; }`;
  assert.deepEqual(lines(css), [[1, "color", "raw colour (hex)"]]);
});

test("shadows must be tokens or none", () => {
  const css = `.a { box-shadow: var(--shadow); }
.b { box-shadow: none; text-shadow: var(--shadow), var(--shadow-focus); }
.c { box-shadow: inset 3px 0 0 var(--c-ai); }`;
  assert.deepEqual(lines(css), [[3, "box-shadow", "shadow that is not a token"]]);
});

test("font families must be tokens", () => {
  const css = `.a { font-family: var(--f-ui); font: inherit; }
.b { font: 600 1rem/1.4 var(--f-ui); }
.c { font-family: "Inter", sans-serif; }
.d { font: 1rem Arial; }`;
  assert.deepEqual(lines(css), [
    [3, "font-family", "font family that is not a token"],
    [4, "font", "font family that is not a token"],
  ]);
});

test("reads values inside at-rules but not their preludes", () => {
  const css = `@media (prefers-color-scheme: dark) {\n  .a { color: #fff; }\n}\n@import url("https://example.test/x.css");`;
  assert.deepEqual(lines(css), [[2, "color", "raw colour (hex)"]]);
});
