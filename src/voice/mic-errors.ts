export type MicProblem = {
  title: string;
  hint: string;
  /** Lasts until the user changes something (a setting, the address): the mic button is disabled. */
  lasting: boolean;
};

/**
 * Why the microphone did not start, in words the user can act on (BUG-046). On a plain-http
 * address (not localhost) the browser hides the microphone altogether, so "allow it in the address
 * bar" would be wrong advice. `err` is a getUserMedia error or a Web Speech error code.
 */
export function micProblem(err: unknown, secure = globalThis.isSecureContext !== false): MicProblem {
  if (!secure)
    return {
      title: "The microphone needs a secure page",
      hint: "Open Dictora over https, or at localhost on this computer. Wispr Flow dictation and typing still work.",
      lasting: true,
    };
  const name = typeof err === "string" ? err : (err as { name?: unknown } | null)?.name;
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "not-allowed":
      return {
        title: "Microphone blocked",
        hint: "Click the lock icon in the address bar → allow the microphone. Or dictate with Wispr Flow.",
        lasting: true,
      };
    case "NotFoundError":
    case "OverconstrainedError":
      return {
        title: "No microphone found",
        hint: "Plug in a microphone or headset and try again, or dictate with Wispr Flow.",
        lasting: false,
      };
    case "NotReadableError":
    case "AbortError":
      return {
        title: "The microphone is busy",
        hint: "Another app may be using it (a call?). Close it and try again, or dictate with Wispr Flow.",
        lasting: false,
      };
    default:
      return {
        title: "The microphone did not start",
        hint: "Try again, or dictate with Wispr Flow.",
        lasting: false,
      };
  }
}
