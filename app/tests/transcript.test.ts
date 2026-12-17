// Unit tests for the transcript seam: the NoteGPT provider adapter
// and extractVideoId, with a fake HttpClient (no network).

import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { NoteGptClient } from "../core/notegpt";
import { NoteGptTranscriptProvider, extractVideoId } from "../core/transcript";

function jsonResponse(data: unknown): HttpResponse {
  return { status: 200, json: async () => data };
}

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

const fakeHttp: HttpClient = {
  async postJson() {
    return jsonResponse({ code: 100000, data: { access_token: "tok123" } });
  },
  async getJson() {
    return jsonResponse(transcriptPayload);
  },
};

describe("NoteGptTranscriptProvider", () => {
  it("provider adapter delegates to the client", async () => {
    const provider = new NoteGptTranscriptProvider(
      new NoteGptClient(fakeHttp, "user@example.com", "secret"),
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
    expect(extractVideoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractVideoId("https://www.youtube.com/live/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });
});
