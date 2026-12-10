export class ApiErr extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint: string;
  readonly data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, hint: string, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.hint = hint;
    this.data = data;
  }
}

/** AI calls wait for the model (up to 20 s on the server), so they get longer than the default. */
export const AI_TIMEOUT_MS = 30_000;

/**
 * Every request has a timeout (default 15 s) and every reply is parsed safely: a hung request, a
 * venue Wi-Fi login page or a proxy's HTML error becomes an ApiErr with a clear message, never a
 * crash (BUG-036).
 */
export async function api<T>(
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  body?: unknown,
  opts: { headers?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
  const signal = opts.signal ? anySignal([opts.signal, timeout]) : timeout;
  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...opts.headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    text = await res.text();
  } catch {
    if (opts.signal?.aborted) throw new ApiErr(0, "aborted", "Cancelled.", "", {});
    if (timeout.aborted)
      throw new ApiErr(
        0,
        "timeout",
        "The server took too long to answer.",
        "Try again — your draft is kept on this screen.",
        {},
      );
    throw new ApiErr(
      0,
      "offline",
      "Can't reach the Dictora server.",
      "Check the connection — your draft is kept on this screen.",
      {},
    );
  }
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiErr(
        res.status,
        "bad_response",
        "The server sent an unexpected reply.",
        "On venue Wi-Fi, open any web page to finish the Wi-Fi login, then try again. If it repeats, reload.",
        { status: res.status },
      );
    }
  }
  if (!res.ok) {
    const e = (json["error"] ?? {}) as Record<string, unknown>;
    throw new ApiErr(
      res.status,
      String(e["code"] ?? "error"),
      String(e["message"] ?? res.statusText),
      String(e["hint"] ?? "Try again."),
      e,
    );
  }
  return json as T;
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      c.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}
