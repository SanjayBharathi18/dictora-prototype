import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/doctor.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $ } from "../lib/dom.ts";
import { autoRefresh } from "../lib/refresh.ts";
import { createBoard } from "./board.ts";

/** The nursing board, `/nursing/` (docs/product.md): today's orders, refreshed every 10 s. */
const cfg = await boot(() => initShell("nursing"));
$("#n-where").textContent = cfg.clinic.name;
const board = createBoard();
await boot(board.load);
autoRefresh(board.load);
