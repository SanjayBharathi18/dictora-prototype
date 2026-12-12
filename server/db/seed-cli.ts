import { loadConfig } from "../config.ts";
import { openDb } from "./connection.ts";
import { createRepos } from "./repos.ts";
import { resetDemo } from "./seed.ts";

const cfg = loadConfig();
const db = openDb(cfg.DATA_DIR);
resetDemo({ cfg, db, repos: createRepos(db) });
db.close();
console.log(`Demo data reset in ${cfg.DATA_DIR}`);
