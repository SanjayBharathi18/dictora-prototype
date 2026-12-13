import { api, ApiErr } from "../lib/api.ts";
import { shareLink } from "../lib/share-link.ts";
import { toast } from "../lib/toast.ts";
import { earcon } from "../voice/earcons.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import type { AppConfig, Visit } from "../../shared/schemas/api.ts";
import type { ReadBack } from "./readback.ts";
import type { Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * The doctor confirms the note (docs/safety.md). Every blocking issue is fixed or accepted first, a
 * pending read-back runs first, and a note changed in another tab is never confirmed unseen.
 * Once confirmed, the visit is locked and signed, and Send is the next step.
 */
export function createConfirm(deps: {
  cfg: AppConfig;
  store: Store;
  voice: Pick<Voice, "speakOut">;
  readBack: Pick<ReadBack, "run">;
  goto: (stage: Stage) => void;
  /** Gets the Send step ready: the take-home QR, the instructions and the message. */
  loadDone: () => Promise<void>;
}) {
  const { cfg, store, voice, readBack, goto, loadDone } = deps;

  /** Resolves true only once the visit is confirmed and locked. */
  async function confirm(): Promise<boolean> {
    const s = store.get();
    if (s.locked) return true;
    if (s.stage !== "review") goto("review");
    const blocking = blockingIssues(store.get().note);
    if (blocking.length) {
      const onlyReadBack = blocking.every((b) => b.kind === "readback_pending");
      if (blocking.some((b) => b.kind === "empty_note")) {
        toast("Nothing to confirm yet. Dictate the diagnosis, the plan or the medicines first.", {
          tone: "warn",
        });
        return false;
      }
      if (onlyReadBack) {
        await readBack.run();
        if (blockingIssues(store.get().note).length) return false;
      } else {
        toast(`${blocking.length} item(s) need your check before confirming.`, { tone: "warn" });
        await voice.speakOut(`${blocking.length} items need your check before confirming.`, "en-IN");
        return false;
      }
    }
    // A note changed in another tab since this doctor last looked is never confirmed unseen.
    const changedElsewhere = () =>
      toast("The note was changed in another tab. Check the latest version, then confirm again.", {
        tone: "warn",
        ms: 8000,
      });
    let res: { visit: Visit; shareCode: string; shareUrl: string };
    try {
      // Saving the last edits can pull in the other tab's changes: show them first.
      if (await store.saveNow()) {
        changedElsewhere();
        return false;
      }
      const version = store.get().version;
      res = await api<{ visit: Visit; shareCode: string; shareUrl: string }>(
        "POST",
        `/visits/${s.visit.id}/confirm`,
        { version },
        { headers: { "idempotency-key": `confirm-${s.visit.id}-${version}` } },
      );
    } catch (err) {
      if (err instanceof ApiErr && err.code === "blocked") {
        toast(`${err.message} ${err.hint}`, { tone: "warn" });
      } else if (err instanceof ApiErr && err.code === "version_conflict") {
        await store.refresh().catch(() => undefined);
        changedElsewhere();
      } else
        toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not confirm. Try again.", {
          tone: "danger",
        });
      return false;
    }
    store.set({ visit: res.visit, locked: true });
    store.ui({ shareUrl: shareLink(cfg, res.shareCode) });
    earcon.done();
    // No Undo: a confirmed visit cannot be reopened (the server has no route for it), so none is offered.
    toast("Confirmed and signed.");
    // The signature is drawn on the prescription just confirmed; Send is one tap from there.
    goto("review");
    // The visit is confirmed from here on: a failed instructions load must not say otherwise.
    await loadDone().catch(() => undefined);
    return true;
  }

  return confirm;
}
