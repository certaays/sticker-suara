import "dotenv/config";
import express from "express";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3001);
const WAHA_URL = (process.env.WAHA_URL || "http://localhost:3000").replace(/\/$/, "");
const WAHA_API_KEY = process.env.WAHA_API_KEY || "";
const WAHA_SESSION = process.env.WAHA_SESSION || "default";

const app = express();
app.use(express.json({ limit: "25mb" }));

interface WahaWebhookPayload {
  event: string;
  session: string;
  payload: {
    id: string;
    from: string;
    fromMe: boolean;
    body?: string;
    hasMedia?: boolean;
    media?: {
      url?: string;
      mimetype?: string;
    };
  };
}

function wahaHeaders(contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (WAHA_API_KEY) headers["X-Api-Key"] = WAHA_API_KEY;
  if (contentType) headers["Content-Type"] = contentType;
  return headers;
}

async function downloadMedia(url: string, destPath: string): Promise<void> {
  const parsed = new URL(url);
  const fixedUrl =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"
      ? `${WAHA_URL}${parsed.pathname}${parsed.search}`
      : url;

  const res = await fetch(fixedUrl, { headers: wahaHeaders() });
  if (!res.ok) {
    throw new Error(`Failed to download media: ${res.status} ${res.statusText}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(destPath, buffer);
}

async function convertToStickerAndVoice(
  inputPath: string,
  stickerPath: string,
  voicePath: string
): Promise<void> {
  // 1. Animated WebP sticker (512x512, max 6s, 15fps)
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-t",
    "6",
    "-vf",
    "fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
    "-vcodec",
    "libwebp",
    "-lossless",
    "0",
    "-compression_level",
    "4",
    "-q:v",
    "60",
    "-loop",
    "0",
    "-an",
    stickerPath,
  ]);

  // 2. OGG Opus voice note
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-c:a",
    "libopus",
    "-b:a",
    "64k",
    "-ar",
    "48000",
    "-ac",
    "1",
    voicePath,
  ]);
}

async function sendFileBase64(
  endpoint: "sendSticker" | "sendVoice",
  chatId: string,
  filePath: string,
  mimetype: string
): Promise<void> {
  const data = (await fs.readFile(filePath)).toString("base64");
  const res = await fetch(`${WAHA_URL}/api/${endpoint}`, {
    method: "POST",
    headers: wahaHeaders("application/json"),
    body: JSON.stringify({
      session: WAHA_SESSION,
      chatId,
      file: {
        mimetype,
        data,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`WAHA ${endpoint} failed (${res.status}): ${text}`);
  }
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  const body = req.body as WahaWebhookPayload;
  if (body.event !== "message" || !body.payload) return;

  const msg = body.payload;
  const text = (msg.body || "").trim().toLowerCase();
  const isCommand = text === "!ss" || text.startsWith("!ss ") || text === "!stickersuara";

  if (!isCommand || !msg.hasMedia || !msg.media?.url) return;
  if (!msg.media.mimetype?.startsWith("video/")) return;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ss-"));
  const inputPath = path.join(tmpDir, "input.mp4");
  const outputPath = path.join(tmpDir, "sticker.mp4");

  try {
    await downloadMedia(msg.media.url, inputPath);
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      inputPath,
      "-t",
      "6",
      "-vf",
      "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black",
      "-c:v",
      "libx264",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath,
    ]);
    await sendFileBase64("sendSticker", msg.from, outputPath, "video/mp4");
  } catch (err) {
    console.error("Failed to process sticker suara:", err);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

app.listen(PORT, () => {
  console.log(`Sticker Suara bot listening on port ${PORT}`);
});

