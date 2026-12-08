import { describe, expect, it, vi } from "vitest";
import { handleTtsRequest } from "./tts.server";

function request(body: unknown = { text: "Olá, tudo bem?", keys: "test-key" }) {
  return new Request("http://localhost/api/tts", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function audioResponse() {
  return Response.json({ candidates: [{ content: { parts: [{ inlineData: { data: "AAA=" } }] } }] });
}

describe("TTS transport recovery", () => {
  it("uses selected healthy positions and reports exhausted ones without credentials", async () => {
    const used: string[] = [];
    const provider: typeof fetch = async (_url, init) => {
      used.push(new Headers(init?.headers).get("x-goog-api-key") ?? "");
      return used.length === 1 ? new Response("quota", { status: 429 }) : audioResponse();
    };
    const response = await handleTtsRequest(request({ text: "Oi", keys: "one two three four five", keyPositions: [3, 4] }), provider);
    expect(used).toEqual(["four", "five"]);
    expect(response.headers.get("X-TTS-Failed-Indices")).toBe("3");
    expect(response.headers.get("X-TTS-Key-Index")).toBe("4");
  });
  it("uses the supported preview model and starts at the selected key position", async () => {
    const urls: string[] = [];
    const usedKeys: string[] = [];
    const provider: typeof fetch = async (url, init) => {
      urls.push(String(url));
      usedKeys.push(new Headers(init?.headers).get("x-goog-api-key") ?? "");
      return usedKeys.length === 1 ? new Response("quota", { status: 429 }) : audioResponse();
    };
    const response = await handleTtsRequest(request({ text: "Oi!", keys: "one two three four", keyOffset: 2 }), provider);
    expect(usedKeys).toEqual(["three", "four"]);
    expect(urls).toEqual(Array(2).fill("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent"));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-TTS-Key-Index")).toBe("3");
  });

  it("does not spend a second key when the model is unavailable", async () => {
    const provider = vi.fn<typeof fetch>(async () => new Response("missing", { status: 404 }));
    expect((await handleTtsRequest(request(), provider)).status).toBe(424);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("sends the selected voice to Google in a single successful call", async () => {
    let calls = 0;
    let sentVoice = "";
    const provider: typeof fetch = async (_url, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      sentVoice = body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
      return audioResponse();
    };
    const response = await handleTtsRequest(request({ text: "Oi!", keys: "test-key", voice: "Sulafat" }), provider);
    expect(response.status).toBe(200);
    expect(sentVoice).toBe("Sulafat");
    expect(calls).toBe(1);
  });

  it("limits unsuccessful generation to two calls even with many keys", async () => {
    let calls = 0;
    const provider: typeof fetch = async () => { calls++; return new Response("quota", { status: 429 }); };
    const response = await handleTtsRequest(request({ text: "Oi!", keys: "one two three four five" }), provider);
    expect(response.status).toBe(424);
    expect(calls).toBe(2);
  });

  it("rejects unsupported voices without using a key", async () => {
    const provider = vi.fn<typeof fetch>();
    const response = await handleTtsRequest(request({ text: "Oi!", keys: "key", voice: "made-up" }), provider);
    expect(response.status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("shares one deadline (under the proxy cut-off) across provider attempts", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const signals: (AbortSignal | null | undefined)[] = [];
    const provider: typeof fetch = async (_url, init) => {
      signals.push(init?.signal);
      if (signals.length === 1) throw new TypeError("fetch failed");
      return audioResponse();
    };
    try {
      const response = await handleTtsRequest(request(), provider);
      expect(response.status).toBe(200);
      expect(timeout).toHaveBeenCalledExactlyOnceWith(15_000);
      expect(signals).toHaveLength(2);
      expect(signals[0]).toBeInstanceOf(AbortSignal);
      expect(signals[0]).toBe(signals[1]);
    } finally {
      timeout.mockRestore();
    }
  });

  it("recovers after the provider connection fails", async () => {
    let calls = 0;
    const provider: typeof fetch = async () => {
      if (++calls === 1) throw new TypeError("fetch failed");
      return audioResponse();
    };
    const response = await handleTtsRequest(request(), provider);
    expect(calls).toBe(2);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("audio/wav");
    const wav = await response.arrayBuffer();
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
    expect(wav.byteLength).toBe(46);
  });

  it("recovers when reading a successful response body fails", async () => {
    let calls = 0;
    const provider: typeof fetch = async () => {
      if (++calls > 1) return audioResponse();
      return new Response(new ReadableStream({
        start(controller) { controller.error(new TypeError("error reading a body from connection")); },
      }));
    };
    const response = await handleTtsRequest(request(), provider);
    expect(response.status).toBe(200);
    expect(calls).toBe(2);
  });

  it("returns a recoverable response instead of throwing if all connections fail", async () => {
    const provider: typeof fetch = async () => { throw new TypeError("fetch failed"); };
    const response = await handleTtsRequest(request(), provider);
    expect(response.status).toBe(424);
    expect(response.headers.get("Content-Type")).toContain("text/plain");
  });

  it("gives up with a recoverable non-5xx status when the shared deadline expires", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    let calls = 0;
    const provider: typeof fetch = async () => { calls++; return audioResponse(); };
    try {
      const response = await handleTtsRequest(request(), provider);
      expect(response.status).toBe(408);
      expect(calls).toBe(0);
    } finally {
      timeout.mockRestore();
    }
  });

  it("rejects malformed field types before contacting the provider", async () => {
    let calls = 0;
    const provider: typeof fetch = async () => { calls++; return audioResponse(); };
    const response = await handleTtsRequest(request({ text: 42, keys: {} }), provider);
    expect(response.status).toBe(400);
    expect(calls).toBe(0);
  });

  it("still reports a missing key without contacting the provider", async () => {
    let calls = 0;
    const provider: typeof fetch = async () => { calls++; return audioResponse(); };
    const response = await handleTtsRequest(request({ text: "Olá" }), provider);
    expect(response.status).toBe(400);
    expect(calls).toBe(0);
  });
});