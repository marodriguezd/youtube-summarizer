// Native HttpClient per shell, so behaviour is identical everywhere
// and independent of WebView CORS policy:
// - Tauri: @tauri-apps/plugin-http (requests run on the Rust side).
// - Capacitor: CapacitorHttp (native HTTP stack on Android).
// - Plain web build: the core's fetchHttpClient. It is a fully working
//   shell, not just a preview: NoteGPT answers with
//   Access-Control-Allow-Origin: * and Gemini reflects the origin
//   (verified live on the deployed GitHub Pages build, 12 Dec 2026).

import {
  fetchHttpClient,
  httpClientFromFetch,
  type HttpClient,
  type HttpResponse,
} from "../core/http";
import { isTauriRuntime } from "./settings";

async function createTauriHttpClient(): Promise<HttpClient> {
  const { fetch } = await import("@tauri-apps/plugin-http");
  return httpClientFromFetch(fetch);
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
