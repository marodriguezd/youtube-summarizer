// Native HttpClient per shell. NoteGPT and YouTube serve no CORS headers to
// a WebView origin, so requests must leave through native code, never the
// WebView's own fetch:
// - Tauri: @tauri-apps/plugin-http (requests run on the Rust side).
// - Capacitor: CapacitorHttp (native HTTP stack on Android).
// - Plain web build: the core's fetchHttpClient. It works in Node/tests and
//   against CORS-friendly endpoints, but a browser will block NoteGPT —
//   the web build is a development/preview shell, the native shells are
//   the product. This limitation is documented in app/README.md.

import { fetchHttpClient, type HttpClient, type HttpResponse } from "../core/http";
import { isTauriRuntime } from "./settings";

function wrapFetch(
  doFetch: (url: string, init?: RequestInit) => Promise<Response>,
): HttpClient {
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
      const r = await doFetch(url, init);
      return toResponse(r);
    },
    async getJson(url, params, headers = {}, timeoutMs?: number) {
      const u = new URL(url);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      const init: RequestInit = { headers };
      if (timeoutMs) init.signal = AbortSignal.timeout(timeoutMs);
      const r = await doFetch(u.toString(), init);
      return toResponse(r);
    },
  };
}

async function createTauriHttpClient(): Promise<HttpClient> {
  const { fetch } = await import("@tauri-apps/plugin-http");
  return wrapFetch(fetch);
}

async function createCapacitorHttpClient(): Promise<HttpClient> {
  const { CapacitorHttp } = await import("@capacitor/core");
  const toResponse = (status: number, data: unknown): HttpResponse => ({
    status,
    json: async () => data,
  });
  return {
    async postJson(url, body, headers = {}, timeoutMs?: number) {
      const r = await CapacitorHttp.post({
        url,
        headers: { "Content-Type": "application/json", ...headers },
        data: body,
        ...(timeoutMs
          ? { connectTimeout: timeoutMs, readTimeout: timeoutMs }
          : {}),
      });
      return toResponse(r.status, r.data);
    },
    async getJson(url, params, headers = {}, timeoutMs?: number) {
      const r = await CapacitorHttp.get({
        url,
        params,
        headers,
        ...(timeoutMs
          ? { connectTimeout: timeoutMs, readTimeout: timeoutMs }
          : {}),
      });
      return toResponse(r.status, r.data);
    },
  };
}

/** Picks the HTTP implementation for the shell the UI runs in. */
export async function createHttpClient(): Promise<HttpClient> {
  if (isTauriRuntime()) return createTauriHttpClient();
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) return createCapacitorHttpClient();
  return fetchHttpClient;
}
