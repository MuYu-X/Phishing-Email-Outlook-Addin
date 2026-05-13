import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { MailSnapshot } from "./types";

function normalizeAttachment(input: MailSnapshot["attachments"][number]) {
  return {
    name: input.name,
    size: input.size ?? null,
    contentType: input.contentType ?? null,
    kind: input.kind,
    sha256: input.sha256 ?? null,
    contentBase64: input.sha256 ? null : (input.contentBase64 ?? null),
    contentText: input.sha256 ? null : (input.contentText ?? null),
    extractedFromArchive: input.extractedFromArchive ?? null,
    archiveEncrypted: input.archiveEncrypted ?? null,
  };
}

export function computeMailSha256(snapshot: MailSnapshot) {
  const canonical = {
    subject: snapshot.subject,
    sender: snapshot.sender,
    bodyHtml: snapshot.bodyHtml,
    bodyText: snapshot.bodyText,
    rawHeaders: snapshot.rawHeaders,
    messageId: snapshot.messageId ?? null,
    source: snapshot.source,
    reportedAttachmentName: snapshot.reportedAttachmentName ?? null,
    attachments: snapshot.attachments.map(normalizeAttachment),
    inlineImages: (snapshot.inlineImages ?? []).map(normalizeAttachment),
  };

  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function persistAnalysisResult(input: {
  snapshot: MailSnapshot;
  report: unknown;
}) {
  const mailSha256 = computeMailSha256(input.snapshot);
  const outputDir = path.resolve(process.cwd(), "analysis-results");
  const filePath = path.join(outputDir, `${mailSha256}.json`);

  const payload = {
    mailSha256,
    savedAt: new Date().toISOString(),
    snapshot: input.snapshot,
    report: input.report,
  };

  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return { mailSha256, filePath };
}
