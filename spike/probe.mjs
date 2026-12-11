#!/usr/bin/env node
// Spike phase 0 — live probe for the Tauri/Capacitor investigation.
//
// Without credentials it probes the door: NoteGPT's login endpoint must answer
// a coherent API error (HTTP 200, code 100020) to non-browser HTTP clients,
// and Gemini's endpoint must be reachable. With credentials in the environment
// it runs the full flow: NoteGPT login -> transcript -> Gemini summary.
//
// Usage:
//   node spike/probe.mjs [videoId]
//   NG_EMAIL=... NG_PASSWORD=... GOOGLE_API_KEY=... node spike/probe.mjs dQw4w9WgXcQ

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  Accept: "application/json, text/plain, */*",
  Origin: "https://notegpt.io",
  Referer: "https://notegpt.io/youtube-transcript-generator",
};
const videoId = process.argv[2] || "dQw4w9WgXcQ";
const { NG_EMAIL, NG_PASSWORD, GOOGLE_API_KEY } = process.env;

async function login(email, password) {
  const r = await fetch("https://notegpt.io/api/v1/auth/email/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...HEADERS },
    body: JSON.stringify({ email, password }),
  });
  return { status: r.status, data: await r.json() };
}

if (!NG_EMAIL || !NG_PASSWORD) {
  const { status, data } = await login("spike-probe@example.invalid", "definitely-wrong");
  console.log(`[door probe] NoteGPT login -> HTTP ${status}, code ${data.code}: ${data.message}`);
  console.log(
    data.code === 100020
      ? "OK: coherent API response to a native client (no bot wall / no UA filtering)."
      : "UNEXPECTED response shape — investigate before building the app.",
  );
  console.log("Set NG_EMAIL/NG_PASSWORD (and GOOGLE_API_KEY) to run the full flow.");
  process.exit(0);
}

const { status, data } = await login(NG_EMAIL, NG_PASSWORD);
if (data.code !== 100000) {
  console.log(`[full flow] login FAILED -> HTTP ${status}, code ${data.code}: ${data.message}`);
  process.exit(1);
}
console.log("[full flow] NoteGPT login OK (token received)");

const url = new URL("https://notegpt.io/api/v2/video-transcript");
url.searchParams.set("platform", "youtube");
url.searchParams.set("video_id", videoId);
const tr = await fetch(url, {
  headers: { ...HEADERS, Authorization: `Bearer ${data.data.access_token}` },
});
const trData = await tr.json();
const transcripts = trData?.data?.transcripts ?? {};
let text = null;
for (const lang of ["es", "es-ES", "es-419", "en", "en-US", "en-GB"]) {
  const tracks = transcripts[lang];
  const segs = tracks?.custom || tracks?.default || tracks?.auto;
  if (segs?.length) { text = segs.map((s) => s.text ?? "").join(" "); break; }
}
if (!text) { console.log(`[full flow] transcript FAILED -> code ${trData.code}`); process.exit(1); }
console.log(`[full flow] transcript OK: ${text.length} chars. Head: ${text.slice(0, 120)}...`);

if (GOOGLE_API_KEY) {
  const g = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GOOGLE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Resume en una frase: ${text.slice(0, 4000)}` }] }],
      }),
    },
  );
  const gData = await g.json();
  const summary = gData?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  console.log(summary ? `[full flow] Gemini OK: ${summary}` : `[full flow] Gemini FAILED: HTTP ${g.status}`);
}
