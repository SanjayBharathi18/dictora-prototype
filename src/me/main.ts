import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/me.css";
import "../styles/me-services.css";
import { bootCover } from "../lib/cover.ts";
import { $ } from "../lib/dom.ts";
import { enterRole } from "../lib/role.ts";
import { startMeApp } from "./app.ts";
import { renderSignin } from "./views/signin.ts";
import { renderProfiles } from "./views/profiles.ts";
import * as home from "./views/home.ts";
import * as record from "./views/record.ts";
import * as visit from "./views/visit.ts";
import * as family from "./views/family.ts";
import * as settings from "./views/settings.ts";
import * as share from "./views/share.ts";
import * as upload from "./views/upload.ts";
import * as talk from "./views/talk.ts";
import * as nearby from "./views/nearby.ts";
import * as orders from "./views/orders.ts";
import * as cover from "./views/cover.ts";

enterRole("patient");
bootCover();

// The patient app: `#/<view>` → that view's `render(ctx)`. Each feature fills its own view file.
startMeApp({
  header: $("#me-header"),
  main: $("#main"),
  dock: $("#me-dock"),
  clock: $("#me-clock"),
  guide: document.getElementById("me-guide"),
  signin: renderSignin,
  profiles: renderProfiles,
  views: {
    home: home.render,
    record: record.render,
    visit: visit.render,
    family: family.render,
    settings: settings.render,
    share: share.render,
    upload: upload.render,
    talk: talk.render,
    nearby: nearby.render,
    orders: orders.render,
    cover: cover.render,
  },
});
