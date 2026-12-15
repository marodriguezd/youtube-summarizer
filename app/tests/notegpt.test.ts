// Unit tests for the NoteGPT client port and extractVideoId, with a fake
// HttpClient (no network), mirroring src/transcriber.py's behavior.

import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { NoteGptClient } from "../core/notegpt";
import { NoteGptTranscriptProvider, extractVideoId } from "../core/transcript";

function jsonResponse(data: unknown): HttpResponse {
  return { status: 200, json: async () => data };
}

class FakeHttp implements HttpClient {
  posts: Array<{ url: string; body: unknown; headers: Record<string, string> | undefined; timeoutMs: number | undefined }> = [];
  gets: Array<{
    url: string;
    params: Record<string, string>;
    headers: Record<string, string> | undefined;
    timeoutMs: number | undefined;
  }> = [];
  private postQueue: HttpResponse[];
  private getQueue: HttpResponse[];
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
  async getJson(
    url: string,
    params: Record<string, string>,
    headers?: Record<string, string>,
    timeoutMs?: number,
  ): Promise<HttpResponse> {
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
    // Timeouts equivalentes a los del bot Python: login 15 s,
    // transcripción 30 s (I-T1).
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

  it("provider adapter delegates to the client", async () => {
    const http = new FakeHttp([loginOk], [jsonResponse(transcriptPayload)]);
    const provider = new NoteGptTranscriptProvider(
      new NoteGptClient(http, "user@example.com", "secret"),
    );
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Hola personalizado");
  });
});

describe("extractVideoId (port of transcriber.extract_video_id)", () => {
  it("extracts from standard URL forms", () => {
    expect(extractVideoId("mira https://www.youtube.com/watch?v=dQw4w9WgXcQ ahora")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(extractVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("sin enlace")).toBeNull();
    expect(extractVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(extractVideoId("https://vimeo.com/12345678901")).toBeNull();
    // Hosts y /live/ en paridad con Python (M-T12).
    expect(extractVideoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://www.youtube.com/live/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });
});
