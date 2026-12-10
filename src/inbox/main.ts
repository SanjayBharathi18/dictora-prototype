import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $, h, replace } from "../lib/dom.ts";

// The doctor's inbox of questions from the patient app (CH-12 builds it; a stub page until then).
await boot(() => initShell("inbox"));
replace(
  $("#main"),
  h("h1", {}, "Patient questions"),
  h(
    "p",
    { class: "muted" },
    "Coming soon: questions your patients send from the app with “Ask my doctor”, each with the part of the record it is about, for you to answer.",
  ),
);
