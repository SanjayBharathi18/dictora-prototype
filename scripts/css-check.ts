// Fails when the look leaks out of the theme file (CH-19, R2). Every stylesheet under src/ except
// src/styles/tokens.css must take its colours, shadows and font families from custom properties.
// Flags a raw colour (hex, rgb(), hsl() and the other colour functions, a named colour such as `white`),
// a box-shadow or text-shadow that is not a token, and a font family that is not a token.
// `transparent`, `currentColor` and the forced-colours system colours are allowed: they are not a look.
//
//   npm run css:check
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

export type Finding = { line: number; property: string; reason: string };

// The CSS named colours (CSS Color 4), without `transparent` and `currentcolor`.
const NAMED = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown " +
    "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan " +
    "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred " +
    "darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink " +
    "deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold " +
    "goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush " +
    "lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey " +
    "lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow " +
    "lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen " +
    "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin " +
    "navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise " +
    "palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue " +
    "saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow " +
    "springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
  ).split(" "),
);
const HEX = /#[0-9a-f]{3,8}\b/i;
const COLOUR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const SHADOW = new Set(["box-shadow", "text-shadow"]);
const ONLY_TOKENS = /^var\(--[\w-]+\)(?:\s*,\s*var\(--[\w-]+\))*$/;
const WIDE_KEYWORD = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

function problem(property: string, value: string): string | null {
  // Look past strings, url() targets and custom property names: "white", url(#abc) and var(--c-red) are not colours.
  const bare = value
    .replace(/"[^"]*"|'[^']*'/g, '""')
    .replace(/url\([^)]*\)/gi, "url()")
    .replace(/var\(\s*--[\w-]+/g, "var(");
  if (HEX.test(bare)) return "raw colour (hex)";
  if (COLOUR_FUNCTION.test(bare)) return "raw colour (colour function)";
  const named = (bare.match(/-?[a-z_][\w-]*/gi) ?? []).find((word) => NAMED.has(word.toLowerCase()));
  if (named) return `raw colour (${named})`;
  const lower = value.toLowerCase();
  if (SHADOW.has(property) && lower !== "none" && !WIDE_KEYWORD.has(lower) && !ONLY_TOKENS.test(value)) {
    return "shadow that is not a token";
  }
  if (property === "font-family" && !WIDE_KEYWORD.has(lower) && !ONLY_TOKENS.test(value)) {
    return "font family that is not a token";
  }
  if (property === "font" && !WIDE_KEYWORD.has(lower) && !/var\(--[\w-]+\)/.test(value)) {
    return "font family that is not a token";
  }
  return null;
}

/** Checks one stylesheet. Selectors and at-rule preludes are skipped; only declaration values are read. */
export function checkCss(css: string): Finding[] {
  const found: Finding[] = [];
  let line = 1;
  let segment = "";
  let segmentLine = 0;
  let depth = 0; // parentheses: a `;` inside url(data:…;…) does not end a declaration
  let quote = "";
  for (let i = 0; i < css.length; i++) {
    const ch = css.charAt(i);
    if (!quote && ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end < 0 ? css.length : end + 2;
      for (let j = i; j < stop; j++) if (css[j] === "\n") line++;
      i = stop - 1;
      continue;
    }
    if (ch === "\n") line++;
    if (quote) {
      if (ch === "\\") {
        segment += ch + (css[i + 1] ?? "");
        i++;
        continue;
      }
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (ch === "{" || ch === "}" || ch === ";")) {
      if (ch !== "{") {
        const colon = segment.indexOf(":");
        const property = segment.slice(0, colon).trim().toLowerCase();
        if (colon > 0 && !property.startsWith("@")) {
          const reason = problem(property, segment.slice(colon + 1).trim());
          if (reason) found.push({ line: segmentLine, property, reason });
        }
      }
      segment = "";
      segmentLine = 0;
      continue;
    }
    if (!segmentLine && !/\s/.test(ch)) segmentLine = line;
    segment += ch;
  }
  return found;
}

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".css"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

function main(): void {
  const files = stylesheets("src").filter((file) => relative("src", file) !== join("styles", "tokens.css"));
  let bad = 0;
  for (const file of files) {
    for (const f of checkCss(readFileSync(file, "utf8"))) {
      bad++;
      console.error(`${file}:${f.line}  ${f.property}: ${f.reason}`);
    }
  }
  if (bad) {
    console.error(
      `\n${bad} value(s) outside the theme file. Add a token to src/styles/tokens.css and use var(--…).`,
    );
    process.exit(1);
  }
  console.log(`css:check passed (${files.length} stylesheets; the look lives in src/styles/tokens.css).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
