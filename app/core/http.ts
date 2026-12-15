// HTTP abstraction (from the phase-0 spike, kept as-is).
//
// Each shell routes requests through its native client (Tauri's HTTP
// plugin on desktop, CapacitorHttp on Android) so behaviour is identical
// everywhere and independent of WebView CORS. The plain web build uses
// the global fetch — and it works in production: NoteGPT answers with
// Access-Control-Allow-Origin: * and Gemini reflects the origin
// (verified live on the deployed GitHub Pages build, 12 Dec 2026).

export interface HttpResponse {
  status: number;
  json(): Promise<unknown>;
}

export interface HttpClient {
  postJson(url: string, body: unknown, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse>;
  getJson(url: string, params: Record<string, string>, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Builds an HttpClient on top of any fetch-shaped function: the global
 * fetch for the web/Node, Tauri's plugin fetch for the desktop shell.
 * One implementation (M-T8): ui/http.ts used to carry a near-verbatim
 * copy of this as wrapFetch.
 */
export function httpClientFromFetch(doFetch: FetchLike): HttpClient {
  const toResponse = (r: Response): HttpResponse => ({
    status: r.status,
    json: () => r.json(),
  });
  return {
    async postJson(url, body, headers = {}, timeoutMs?: number) {
      const init: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      };
      if (timeoutMs) init.signal = AbortSignal.timeout(timeoutMs);
      return toResponse(await doFetch(url, init));
    },
    async getJson(url, params, headers = {}, timeoutMs?: number) {
      const u = new URL(url);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      const init: RequestInit = { headers };
      if (timeoutMs) init.signal = AbortSignal.timeout(timeoutMs);
      return toResponse(await doFetch(u.toString(), init));
    },
  };
}

export const fetchHttpClient: HttpClient = httpClientFromFetch(
  (url, init) => fetch(url, init),
);
