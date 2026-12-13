import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/pharmacy.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { autoRefresh } from "../lib/refresh.ts";
import { setRole } from "../lib/role.ts";
import { $ } from "../lib/dom.ts";
import { createBoard } from "./board.ts";

await boot(() => initShell("pharmacy"));

const lists = $("#lists");
const board = createBoard({ greet: $("#greet"), lists });

await boot(() => board.load());
lists.removeAttribute("aria-busy");
autoRefresh(() => board.load());

// The pharmacy header has no menu: the footer's link leaves the role for the start page, with no cover.
$("#switch-role").addEventListener("click", () => setRole(null));
