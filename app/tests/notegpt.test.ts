// Unit tests for the NoteGPT client port, with a fake HttpClient
// (no network), mirroring src/transcriber.py's behavior. The provider
// adapter and extractVideoId live in tests/transcript.test.ts.

import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { NoteGptClient } from "../core/notegpt";

function jsonResponse(data: unknown): HttpResponse {
  return { status: 200, json: async () => data };
}

class FakeHttp implements HttpClient {
  readonly posts: Array<{
    url: string;
    body: unknown;
    headers: Record<string, string> | undefined;
    timeoutMs: number | undefined;
  }> = [];
  readonly gets: Array<{
    url: string;
    params: Record<string, string>;
    headers: Record<string, string> | undefined;
    timeoutMs: number | undefined;
  }> = [];
  private readonly postQueue: HttpResponse[];
  private readonly getQueue: HttpResponse[];

  constructor(posts: HttpResponse[], gets: HttpResponse[]) {
    this.postQueue = [...posts];
    this.getQueue = [...gets];
  }

  async postJson(url: string, body: unknown, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse> {
    this.posts.push({ url, body, headers, timeoutMs });
    const next = this.postQueue.shift();
    if (!next) throw new Error("FakeHttp: no more queued POST responses");
    return next;
  }

  async getJson(url: string, params: Record<string, string>, headers?: Record<string, string>, timeoutMs?: number): Promise<HttpResponse> {
    this.gets.push({ url, params, headers, timeoutMs });
    const next = this.getQueue.shift();
    if (!next) throw new Error("FakeHttp: no more queued GET responses");
    return next;
  }
}

const loginOk = jsonResponse({ code: 100000, data: { access_token: "tok123" } });

const transcriptPayload = {
  code: 100000,
  data: {
    transcripts: {
      en: { default: [{ text: "Hello" }, { text: "world" }] },
      es: {
        auto: [{ text: "auto ignorado" }],
        default: [{ text: "Hola" }, { text: "mundo" }],
        custom: [{ text: "Hola" }, { text: "personalizado" }],
      },
    },
  },
};

describe("NoteGptClient", () => {
  it("logs in and fetches with language + track priority (es custom first)", async () => {
    const http = new FakeHttp([loginOk], [jsonResponse(transcriptPayload)]);
    const client = new NoteGptClient(http, "user@example.com", "secret");
    const text = await client.fetchTranscript("dQw4w9WgXcQ");
    expect(text).toBe("Hola personalizado");
    expect(http.posts.length).toBe(1);
    expect(http.gets[0]?.params).toEqual({ platform: "youtube", video_id: "dQw4w9WgXcQ" });
    expect(http.gets[0]?.headers?.Authorization).toBe("Bearer tok123");
    expect(http.gets[0]?.headers?.Origin).toBe("https://notegpt.io");
    expect(http.posts[0]?.timeoutMs).toBe(15_000);
    expect(http.gets[0]?.timeoutMs).toBe(30_000);
  });

  it("reuses the session within the TTL (single login for two fetches)", async () => {
    const http = new FakeHttp(
      [loginOk],
      [jsonResponse(transcriptPayload), jsonResponse(transcriptPayload)],
    );
    const client = new NoteGptClient(http, "user@example.com", "secret");
    await client.fetchTranscript("dQw4w9WgXcQ");
    await client.fetchTranscript("dQw4w9WgXcQ");
    expect(http.posts.length).toBe(1);
    expect(http.gets.length).toBe(2);
  });

  it("forces re-login on session-expiry codes and retries", async () => {
    const http = new FakeHttp(
      [loginOk, loginOk],
      [jsonResponse({ code: 100020 }), jsonResponse(transcriptPayload)],
    );
    const client = new NoteGptClient(http, "user@example.com", "secret");
    const text = await client.fetchTranscript("dQw4w9WgXcQ");
    expect(text).toBe("Hola personalizado");
    expect(http.posts.length).toBe(2);
  });

  it("returns null when login is rejected", async () => {
    const http = new FakeHttp([jsonResponse({ code: 100020, message: "bad credentials" })], []);
    const client = new NoteGptClient(http, "user@example.com", "wrong");
    expect(await client.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(http.gets.length).toBe(0);
  });

  it("returns null without credentials", async () => {
    const http = new FakeHttp([], []);
    const client = new NoteGptClient(http);
    expect(await client.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
  });

  it("forces re-login also on 164003 (today's 'login expired') and retries", async () => {
    const http = new FakeHttp(
      [loginOk, loginOk],
      [jsonResponse({ code: 164003, message: "login expired" }), jsonResponse(transcriptPayload)],
    );
    const client = new NoteGptClient(http, "user@example.com", "secret");
    const text = await client.fetchTranscript("dQw4w9WgXcQ");
    expect(text).toBe("Hola personalizado");
    expect(http.posts.length).toBe(2);
    expect(client.lastError).toBeNull();
  });

  it("lastError keeps the real code and message when the session stays expired", async () => {
    const http = new FakeHttp(
      [loginOk, loginOk],
      [
        jsonResponse({ code: 164003, message: "login expired" }),
        jsonResponse({ code: 164003, message: "login expired" }),
      ],
    );
    const client = new NoteGptClient(http, "user@example.com", "secret");
    expect(await client.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(client.lastError).toBe("NoteGPT: code 164003: login expired");
  });

  it("lastError keeps the real login rejection", async () => {
    const http = new FakeHttp([jsonResponse({ code: 100020, message: "bad credentials" })], []);
    const client = new NoteGptClient(http, "user@example.com", "wrong");
    expect(await client.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(client.lastError).toBe("NoteGPT login: code 100020: bad credentials");
  });

});
