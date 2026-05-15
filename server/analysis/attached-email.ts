import PostalMime from "postal-mime";
import { createHash } from "node:crypto";
import type { AttachmentSnapshot, MailSnapshot } from "../types";

function firstHeaderValue(headers: Array<{ key: string; value: string }>, name: string) {
  return headers.find((header) => header.key.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function buildRawHeaders(headers: Array<{ key: string; value: string }>) {
  return headers.map((header) => `${header.key}: ${header.value}`).join("\r\n");
}

function toBase64(value: string | ArrayBuffer | Uint8Array | null | undefined) {
  if (!value) return undefined;

  if (typeof value === "string") {
    return Buffer.from(value, "utf8").toString("base64");
  }

  if (value instanceof Uint8Array) {
    return Buffer.from(value).toString("base64");
  }

  return Buffer.from(value).toString("base64");
}

async function sha256Hex(bytes: Uint8Array) {
  return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

async function parseAttachment(item: {
  filename?: string | null;
  mimeType?: string | null;
  content?: string | ArrayBuffer | Uint8Array | null;
}) {
  const contentBase64 = toBase64(item.content);
  const bytes = contentBase64 ? Buffer.from(contentBase64, "base64") : undefined;
  const sha256 = bytes ? await sha256Hex(bytes) : undefined;

  const lowerName = (item.filename ?? "").toLowerCase();
  const kind = lowerName.endsWith(".eml")
    ? "eml"
    : lowerName.endsWith(".ics")
      ? "icalendar"
      : contentBase64
        ? "base64"
        : "unknown";

  const attachment: AttachmentSnapshot = {
    id: item.filename ?? `attachment-${Math.random().toString(36).slice(2, 10)}`,
    name: item.filename ?? "attachment",
    size: bytes?.byteLength,
    contentType: item.mimeType ?? undefined,
    kind,
    sha256,
    contentBase64,
    contentText: typeof item.content === "string" ? item.content : undefined,
  };

  return attachment;
}

function isImageAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  const lowerName = attachment.name.toLowerCase();
  return contentType.startsWith("image/") || /\.(png|jpe?g|gif|bmp|webp)$/i.test(lowerName);
}

function getAttachedEmailSource(attachment: AttachmentSnapshot) {
  if (attachment.contentText) {
    return attachment.contentText;
  }

  if (attachment.contentBase64) {
    try {
      return Buffer.from(attachment.contentBase64, "base64").toString("utf8");
    } catch {
      return "";
    }
  }

  return "";
}

export async function parseAttachedEmailSnapshot(
  parentSnapshot: MailSnapshot,
  attachment: AttachmentSnapshot,
): Promise<MailSnapshot | null> {
  if (attachment.kind !== "eml") {
    return null;
  }

  const source = getAttachedEmailSource(attachment);
  if (!source) {
    return null;
  }

  const parser = new PostalMime();
  const parsed = await parser.parse(source);
  const parsedAttachments = await Promise.all((parsed.attachments ?? []).map(parseAttachment));
  const inlineImages = parsedAttachments.filter(isImageAttachment);
  const regularAttachments = parsedAttachments.filter((item) => !isImageAttachment(item));
  const from = parsed.from?.address ?? parsed.from?.name ?? parentSnapshot.sender;

  return {
    subject: parsed.subject ?? parentSnapshot.subject,
    sender: from,
    bodyHtml: parsed.html || "",
    bodyText: parsed.text || "",
    rawHeaders: buildRawHeaders(parsed.headers ?? []),
    attachments: regularAttachments,
    inlineImages,
    messageId: firstHeaderValue(parsed.headers ?? [], "Message-ID") || parentSnapshot.messageId,
    receivedAt: parentSnapshot.receivedAt,
    source: "attached-email",
    reportedAttachmentName: attachment.name,
  };
}

export async function resolveAnalysisTarget(snapshot: MailSnapshot): Promise<MailSnapshot> {
  const attachedEmail = snapshot.attachments.find((attachment) => attachment.kind === "eml");
  if (!attachedEmail) {
    return snapshot;
  }

  try {
    const parsed = await parseAttachedEmailSnapshot(snapshot, attachedEmail);
    return parsed ?? snapshot;
  } catch {
    return snapshot;
  }
}
