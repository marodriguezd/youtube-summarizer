// HTTP transport contract for the core. Each shell supplies a client
// backed by its native stack (Tauri plugin-http, CapacitorHttp) so
// requests bypass WebView CORS; the web build uses fetchHttpClient.

export interface HttpResponse {
  status: number;
  json(): Promise<unknown>;
}

export interface HttpClient {
  postJson(url: string, body: unknown, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse>;
  getJson(url: string, params: Record<string, string>, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export function httpClientFromFetch(doFetch: FetchLike): HttpClient {
  const toResponse = (r: Response): HttpResponse => ({
    status: r.status,
    json: () => r.json(),
  });
  return {
    async postJson(url, body, headers = {}, timeoutMs) {
      const init: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      };
      if (timeoutMs) init.signal = AbortSignal.timeout(timeoutMs);
      return toResponse(await doFetch(url, init));
    },
    async getJson(url, params, headers = {}, timeoutMs) {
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
