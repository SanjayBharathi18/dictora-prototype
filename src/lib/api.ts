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

export async function api<T>(
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  body?: unknown,
  opts: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...opts.headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    throw new ApiErr(
      0,
      "offline",
      "Can't reach the Dictora server.",
      "Check the connection — your draft is kept on this screen.",
      {},
    );
  }
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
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
