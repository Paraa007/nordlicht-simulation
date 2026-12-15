#!/usr/bin/env node
// Kleines Werkzeug für die Medien-Erzeugung über OpenRouter.
// Der Schlüssel kommt ausschließlich aus der Umgebung (OPENROUTER_API_KEY)
// und wird nie ausgegeben oder in Dateien geschrieben.
//
// Aufrufe:
//   node or.mjs key
//   node or.mjs image --model M --prompt-file p.txt --out bild.png [--resolution 2K] [--aspect 16:9] [--ref a.png ...]
//   node or.mjs tts   --model M --voice V --text-file t.txt --out ton.mp3 [--format mp3|pcm|wav] [--instructions "..."] [--speed 1.0] [--options '{"anbieter":{...}}']
//   node or.mjs stt   --model M --in ton.mp3 [--lang de]
//   node or.mjs video --body-file anfrage.json --out clip.mp4
//   node or.mjs hoeren --model M --in ton.mp3 --frage "..."
//
// In der JSON-Datei für "video" werden Zeichenketten der Form "@datei:/pfad"
// durch eine base64-Daten-URL der Datei ersetzt.

import { readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";

const ORIGIN = "https://openrouter.ai";
const key = process.env.OPENROUTER_API_KEY;
if (!key) {
  console.error("OPENROUTER_API_KEY fehlt in der Umgebung.");
  process.exit(2);
}

const HEAD = { Authorization: `Bearer ${key}`, "X-Title": "media-tool" };
const JSONHEAD = { ...HEAD, "Content-Type": "application/json" };

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const name = a.slice(2);
      const next = argv[i + 1];
      const value = next === undefined || next.startsWith("--") ? true : argv[++i];
      if (out[name] === undefined) out[name] = value;
      else out[name] = [].concat(out[name], value);
    } else out._.push(a);
  }
  return out;
}

const MIME = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".mp4": "video/mp4",
};

async function dataUrl(path) {
  const mime = MIME[extname(path).toLowerCase()];
  if (!mime) throw new Error(`Unbekannter Dateityp: ${path}`);
  const buf = await readFile(path);
  return `data:${mime};base64,${buf.toString("base64")}`;
}

async function fail(res) {
  const text = await res.text();
  throw new Error(`HTTP ${res.status}: ${text.slice(0, 1500)}`);
}

async function usage() {
  const res = await fetch(`${ORIGIN}/api/v1/key`, { headers: HEAD });
  if (!res.ok) await fail(res);
  const { data } = await res.json();
  return { usage: data.usage, limit: data.limit, remaining: data.limit_remaining };
}

async function cmdKey() {
  console.log(JSON.stringify(await usage()));
}

async function cmdImage(a) {
  const body = {
    model: a.model,
    prompt: (await readFile(a["prompt-file"], "utf8")).trim(),
    response_format: "b64_json",
  };
  if (a.resolution) body.resolution = a.resolution;
  if (a.aspect) body.aspect_ratio = a.aspect;
  if (a.quality) body.quality = a.quality;
  if (a.seed) body.seed = Number(a.seed);
  if (a.ref) {
    body.input_references = [];
    for (const r of [].concat(a.ref)) {
      body.input_references.push({ type: "image_url", image_url: { url: await dataUrl(r) } });
    }
  }
  const res = await fetch(`${ORIGIN}/api/v1/images`, { method: "POST", headers: JSONHEAD, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
  const json = await res.json();
  const item = json.data?.[0];
  if (!item?.b64_json) throw new Error(`Kein Bild in der Antwort: ${JSON.stringify(json).slice(0, 600)}`);
  await writeFile(a.out, Buffer.from(item.b64_json, "base64"));
  console.log(JSON.stringify({ out: a.out, media_type: item.media_type, cost: json.usage?.cost }));
}

async function cmdTts(a) {
  const body = {
    model: a.model,
    input: (await readFile(a["text-file"], "utf8")).trim(),
    response_format: a.format || "mp3",
  };
  if (a.voice) body.voice = a.voice;
  if (a.instructions) body.instructions = a.instructions;
  if (a.speed) body.speed = Number(a.speed);
  if (a.options) body.provider = { options: JSON.parse(a.options) };
  const res = await fetch(`${ORIGIN}/api/v1/audio/speech`, { method: "POST", headers: JSONHEAD, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(a.out, buf);
  console.log(JSON.stringify({ out: a.out, bytes: buf.length, type: res.headers.get("content-type"), gen: res.headers.get("x-generation-id") }));
}

async function cmdStt(a) {
  const buf = await readFile(a.in);
  const body = {
    model: a.model || "openai/whisper-large-v3",
    input_audio: { data: buf.toString("base64"), format: extname(a.in).slice(1).toLowerCase() },
    temperature: 0,
  };
  if (a.lang) body.language = a.lang;
  const res = await fetch(`${ORIGIN}/api/v1/audio/transcriptions`, { method: "POST", headers: JSONHEAD, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
  const json = await res.json();
  console.log(JSON.stringify({ text: json.text, cost: json.usage?.cost }));
}

async function resolveFiles(node) {
  if (typeof node === "string") return node.startsWith("@datei:") ? dataUrl(node.slice(7)) : node;
  if (Array.isArray(node)) return Promise.all(node.map(resolveFiles));
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = await resolveFiles(v);
    return out;
  }
  return node;
}

async function cmdVideo(a) {
  const body = await resolveFiles(JSON.parse(await readFile(a["body-file"], "utf8")));
  const res = await fetch(`${ORIGIN}/api/v1/videos`, { method: "POST", headers: JSONHEAD, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
  const job = await res.json();
  console.error(`Auftrag ${job.id}: ${job.status}`);
  let status = job;
  const pause = Number(a.pause || 15) * 1000;
  for (let i = 0; i < 160 && !["completed", "failed", "cancelled", "expired"].includes(status.status); i += 1) {
    await new Promise((r) => setTimeout(r, pause));
    const poll = await fetch(job.polling_url, { headers: HEAD });
    if (!poll.ok) { console.error(`Abfrage ${poll.status}`); continue; }
    status = await poll.json();
    console.error(`  ${status.status} ${status.status_detail ?? ""} ${status.progress ?? ""}`);
  }
  if (status.status !== "completed") {
    throw new Error(`Auftrag endet mit ${status.status}: ${status.error ?? ""}`);
  }
  const url = status.unsigned_urls?.[0];
  if (!url) throw new Error("Keine Ausgabe-URL.");
  const dl = await fetch(url, { headers: HEAD });
  if (!dl.ok) await fail(dl);
  const buf = Buffer.from(await dl.arrayBuffer());
  await writeFile(a.out, buf);
  console.log(JSON.stringify({ out: a.out, bytes: buf.length, id: job.id, cost: status.usage?.cost }));
}

// Lässt ein hörfähiges Modell eine Tondatei beschreiben (Ersatz fürs eigene Anhören).
async function cmdHoeren(a) {
  const buf = await readFile(a.in);
  const body = {
    model: a.model || "openai/gpt-audio-mini",
    max_tokens: Number(a["max-tokens"] || 700),
    messages: [{
      role: "user",
      content: [
        { type: "text", text: a.frage },
        { type: "input_audio", input_audio: { data: buf.toString("base64"), format: extname(a.in).slice(1).toLowerCase() } },
      ],
    }],
  };
  const res = await fetch(`${ORIGIN}/api/v1/chat/completions`, { method: "POST", headers: JSONHEAD, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
  const json = await res.json();
  console.log(json.choices?.[0]?.message?.content ?? JSON.stringify(json).slice(0, 800));
}

const [cmd, ...rest] = process.argv.slice(2);
const a = args(rest);
const table = { key: cmdKey, image: cmdImage, tts: cmdTts, stt: cmdStt, video: cmdVideo, hoeren: cmdHoeren };
if (!table[cmd]) {
  console.error("Befehle: key | image | tts | stt | video | hoeren");
  process.exit(2);
}
table[cmd](a).catch((err) => {
  console.error(String(err.message || err));
  process.exit(1);
});
