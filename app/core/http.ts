// HTTP abstraction (from the phase-0 spike, kept as-is).
//
// The app cannot use the WebView's fetch for NoteGPT/YouTube (no CORS), so in
// the real app this interface is implemented by Tauri's HTTP plugin on desktop
// and by CapacitorHttp on Android. In Node, the global fetch is used, which is
// the same class of native client: no CORS, arbitrary headers.

export interface HttpResponse {
  status: number;
  json(): Promise<unknown>;
}

export interface HttpClient {
  postJson(url: string, body: unknown, headers?: Record<string, string>): Promise<HttpResponse>;
  getJson(url: string, params: Record<string, string>, headers?: Record<string, string>): Promise<HttpResponse>;
}

export const fetchHttpClient: HttpClient = {
  async postJson(url, body, headers = {}) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: () => r.json() };
  },
  async getJson(url, params, headers = {}) {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const r = await fetch(u, { headers });
    return { status: r.status, json: () => r.json() };
  },
};
