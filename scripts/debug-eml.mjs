import fs from "node:fs/promises";
import PostalMime from "postal-mime";
import { runAnalysis } from "../server/analysis/pipeline.ts";

const inputPath = process.argv[2];

if (!inputPath) {
  console.error("Usage: node scripts/debug-eml.mjs <path-to-eml>");
  process.exit(1);
}

const raw = await fs.readFile(inputPath, "utf8");
const parser = new PostalMime();
const parsed = await parser.parse(raw);

function toBase64(value) {
  if (!value) return undefined;
  if (typeof value === "string") return Buffer.from(value, "utf8").toString("base64");
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  return Buffer.from(value).toString("base64");
}

const attachments = await Promise.all(
  (parsed.attachments ?? []).map(async (item, index) => {
    const contentBase64 = toBase64(item.content);
    return {
      id: item.filename ?? `attachment-${index}`,
      name: item.filename ?? `attachment-${index}`,
      size: contentBase64 ? Buffer.from(contentBase64, "base64").byteLength : undefined,
      contentType: item.mimeType ?? undefined,
      kind: (item.filename ?? "").toLowerCase().endsWith(".eml")
        ? "eml"
        : contentBase64
          ? "base64"
          : "unknown",
      contentBase64,
      contentText: typeof item.content === "string" ? item.content : undefined,
    };
  }),
);

const snapshot = {
  subject: parsed.subject ?? "",
  sender: parsed.from?.address ?? parsed.from?.name ?? "",
  bodyHtml: parsed.html || "",
  bodyText: parsed.text || "",
  rawHeaders: (parsed.headers ?? []).map((h) => `${h.key}: ${h.value}`).join("\r\n"),
  attachments,
  inlineImages: [],
  messageId: "",
  receivedAt: new Date().toISOString(),
  source: "current-item",
};

const report = await runAnalysis(snapshot, {});
console.log(report.summary);
