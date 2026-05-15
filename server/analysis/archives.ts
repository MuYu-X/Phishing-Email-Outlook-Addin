import AdmZip from "adm-zip";
import { path7za } from "7zip-bin";
import SevenZip from "node-7z";
import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { AttachmentSnapshot, MailSnapshot } from "../types";

const { extractFull } = SevenZip;

export type ArchiveProcessingResult = {
  attachmentName: string;
  archiveType: "zip" | "7z";
  encrypted: boolean;
  status: "extracted" | "password-required" | "password-not-found" | "error" | "skipped";
  extractedCount: number;
  extractedNames: string[];
  note?: string;
};

const MAX_ARCHIVE_ENTRIES = 20;
const MAX_ENTRY_SIZE = 10 * 1024 * 1024;
const MAX_TOTAL_EXTRACTED_SIZE = 25 * 1024 * 1024;

function sha256Hex(bytes: Uint8Array) {
  return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

function isZipAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  const lowerName = attachment.name.toLowerCase();
  return contentType.includes("zip") || contentType.includes("compressed") || lowerName.endsWith(".zip");
}

function is7zAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  const lowerName = attachment.name.toLowerCase();
  return contentType.includes("7z") || lowerName.endsWith(".7z");
}

function attachmentKindFromName(name: string, hasBase64: boolean) {
  const lowerName = name.toLowerCase();
  if (lowerName.endsWith(".eml")) return "eml";
  if (lowerName.endsWith(".msg")) return "msg";
  if (lowerName.endsWith(".ics")) return "icalendar";
  if (lowerName.endsWith(".zip")) return "zip";
  if (lowerName.endsWith(".7z")) return "7z";
  return hasBase64 ? "base64" : "unknown";
}

function isTextLike(name: string, contentType?: string) {
  const lowerName = name.toLowerCase();
  const lowerType = (contentType ?? "").toLowerCase();
  return (
    lowerType.startsWith("text/") ||
    lowerType.includes("message/") ||
    /\.(txt|csv|log|html?|url|eml|xml|json|js|vbs|ps1|bat|cmd|hta)$/i.test(lowerName)
  );
}

function maybeTextContent(bytes: Buffer, name: string, contentType?: string) {
  if (!isTextLike(name, contentType)) return undefined;
  const text = bytes.toString("utf8");
  const nullCount = (text.match(/\u0000/g) ?? []).length;
  return nullCount > 0 ? undefined : text;
}

function stripSurroundingQuotes(value: string) {
  return value.replace(/^['"`<(\[]+|[>'"`)\],.;:]+$/g, "");
}

function normalizeDecodedHtmlText(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function extractPasswordCandidates(snapshot: MailSnapshot) {
  const haystack = [
    snapshot.bodyText,
    snapshot.bodyHtml,
    normalizeDecodedHtmlText(snapshot.bodyHtml),
  ].join("\n");

  const chineseArchivePasswordPattern =
    /(?:\u89e3\u538b\u5bc6\u7801|\u538b\u7f29\u5305\u5bc6\u7801|\u9644\u4ef6\u5bc6\u7801|\u5bc6\u7801)\s*(?:\u662f|\u4e3a|:|\uff1a|=|-)?\s*["'`]?([^\s"'`<>\uff0c\u3002\uff1b;]{1,64})/g;
  const mixedPasswordPattern =
    /(?:password|\u5bc6\u7801)\s*[:\uff1a=]\s*([A-Za-z0-9!@#$%^&*._+-]{1,64})/gi;

  const patterns = [
    /(?:zip\s*password|archive\s*password|unzip\s*password|password|passcode|passwd|pwd)\s*(?:is|=|:|-)?\s*["'`]?([^\s"'`<>\uff0c\u3002\uff1b;]{1,64})/gi,
    chineseArchivePasswordPattern,
    mixedPasswordPattern,
  ];

  const candidates: string[] = [];
  for (const pattern of patterns) {
    for (const match of haystack.matchAll(pattern)) {
      const candidate = stripSurroundingQuotes(match[1] ?? "").trim();
      if (candidate && candidate.length <= 64) {
        candidates.push(candidate);
      }
    }
  }

  return [...new Set(candidates)];
}

function buildExtractedAttachment(input: {
  archiveName: string;
  entryName: string;
  bytes: Buffer;
  encrypted: boolean;
}): AttachmentSnapshot {
  const contentBase64 = input.bytes.toString("base64");
  const contentText = maybeTextContent(input.bytes, input.entryName);
  return {
    id: `${input.archiveName}:${input.entryName}`,
    name: path.basename(input.entryName),
    size: input.bytes.byteLength,
    kind: attachmentKindFromName(input.entryName, true),
    sha256: sha256Hex(input.bytes),
    contentBase64,
    contentText,
    extractedFromArchive: input.archiveName,
    archiveEncrypted: input.encrypted,
  };
}

function processZipAttachment(attachment: AttachmentSnapshot, passwords: string[]) {
  const bytes = attachment.contentBase64 ? Buffer.from(attachment.contentBase64, "base64") : null;
  if (!bytes) {
    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "zip" as const,
        encrypted: false,
        status: "skipped" as const,
        extractedCount: 0,
        extractedNames: [],
        note: "No archive bytes available",
      },
      extracted: [] as AttachmentSnapshot[],
    };
  }

  try {
    const zip = new AdmZip(bytes);
    const entries = zip.getEntries().filter((entry) => !entry.isDirectory);
    const encrypted = entries.some((entry) => {
      const header = entry.header as AdmZip.EntryHeader & { encrypted?: boolean; encripted?: boolean };
      return Boolean((header as { encrypted?: boolean }).encrypted || header.encripted);
    });

    if (encrypted && passwords.length === 0) {
      return {
        result: {
          attachmentName: attachment.name,
          archiveType: "zip" as const,
          encrypted: true,
          status: "password-not-found" as const,
          extractedCount: 0,
          extractedNames: [],
          note: "No password candidate found in message body",
        },
        extracted: [] as AttachmentSnapshot[],
      };
    }

    const attemptedPasswords = encrypted ? passwords : [undefined];
    let matchedPassword: string | undefined;
    let extracted: AttachmentSnapshot[] = [];

    for (const password of attemptedPasswords) {
      try {
        let totalExtractedSize = 0;
        const collected: AttachmentSnapshot[] = [];

        for (const entry of entries.slice(0, MAX_ARCHIVE_ENTRIES)) {
          if (entry.header.size > MAX_ENTRY_SIZE) continue;
          if (totalExtractedSize + entry.header.size > MAX_TOTAL_EXTRACTED_SIZE) break;

          const data = password ? zip.readFile(entry, password) : zip.readFile(entry);
          if (!data) throw new Error("Archive entry returned no data");

          totalExtractedSize += data.byteLength;
          collected.push(
            buildExtractedAttachment({
              archiveName: attachment.name,
              entryName: entry.entryName,
              bytes: data,
              encrypted,
            }),
          );
        }

        extracted = collected;
        matchedPassword = password;
        break;
      } catch {
        extracted = [];
      }
    }

    if (encrypted && !matchedPassword) {
      return {
        result: {
          attachmentName: attachment.name,
          archiveType: "zip" as const,
          encrypted: true,
          status: "password-required" as const,
          extractedCount: 0,
          extractedNames: [],
          note: "Password candidates did not unlock the archive",
        },
        extracted: [] as AttachmentSnapshot[],
      };
    }

    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "zip" as const,
        encrypted,
        status: "extracted" as const,
        extractedCount: extracted.length,
        extractedNames: extracted.map((item) => item.name),
        note: encrypted ? "Archive extracted with a body-derived password" : "Archive extracted without password",
      },
      extracted,
    };
  } catch (error) {
    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "zip" as const,
        encrypted: false,
        status: "error" as const,
        extractedCount: 0,
        extractedNames: [],
        note: error instanceof Error ? error.message : String(error),
      },
      extracted: [] as AttachmentSnapshot[],
    };
  }
}

async function writeTempArchiveFile(attachment: AttachmentSnapshot) {
  const bytes = attachment.contentBase64 ? Buffer.from(attachment.contentBase64, "base64") : null;
  if (!bytes) return null;

  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "phish-archive-"));
  const archivePath = path.join(tempRoot, attachment.name);
  await fs.writeFile(archivePath, bytes);
  return { tempRoot, archivePath };
}

function extract7zPromise(archivePath: string, outDir: string, password?: string) {
  return new Promise<void>((resolve, reject) => {
    const options: Record<string, string | boolean> = {
      $bin: path7za,
      recursive: true,
    };
    if (password) {
      options.password = password;
    }

    const stream = extractFull(archivePath, outDir, options);
    let stderr = "";

    stream.on("data", (data: unknown) => {
      const line = String(data ?? "");
      if (/Error|Wrong password|Can not open encrypted archive|Data Error/i.test(line)) {
        stderr += line;
      }
    });
    stream.on("error", (error: unknown) => reject(error));
    stream.on("end", () => {
      if (stderr) {
        reject(new Error(stderr.trim()));
        return;
      }
      resolve();
    });
  });
}

async function collectExtractedFiles(root: string) {
  const files: string[] = [];

  async function walk(current: string) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        files.push(fullPath);
      }
    }
  }

  await walk(root);
  return files;
}

async function process7zAttachment(attachment: AttachmentSnapshot, passwords: string[]) {
  const temp = await writeTempArchiveFile(attachment);
  if (!temp) {
    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "7z" as const,
        encrypted: true,
        status: "skipped" as const,
        extractedCount: 0,
        extractedNames: [],
        note: "No archive bytes available",
      },
      extracted: [] as AttachmentSnapshot[],
    };
  }

  const cleanup = async () => {
    await fs.rm(temp.tempRoot, { recursive: true, force: true });
  };

  try {
    const attemptedPasswords = passwords.length ? passwords : [undefined];
    let matchedPassword: string | undefined;
    let extracted: AttachmentSnapshot[] = [];

    for (const password of attemptedPasswords) {
      const outDir = path.join(temp.tempRoot, `out-${randomUUID()}`);
      await fs.mkdir(outDir, { recursive: true });

      try {
        await extract7zPromise(temp.archivePath, outDir, password);
        const files = (await collectExtractedFiles(outDir)).slice(0, MAX_ARCHIVE_ENTRIES);

        let totalExtractedSize = 0;
        const collected: AttachmentSnapshot[] = [];
        for (const filePath of files) {
          const stat = await fs.stat(filePath);
          if (stat.size > MAX_ENTRY_SIZE) continue;
          if (totalExtractedSize + stat.size > MAX_TOTAL_EXTRACTED_SIZE) break;

          const bytes = await fs.readFile(filePath);
          totalExtractedSize += bytes.byteLength;
          collected.push(
            buildExtractedAttachment({
              archiveName: attachment.name,
              entryName: path.relative(outDir, filePath),
              bytes,
              encrypted: true,
            }),
          );
        }

        extracted = collected;
        matchedPassword = password;
        break;
      } catch {
        extracted = [];
      }
    }

    if (!matchedPassword) {
      return {
        result: {
          attachmentName: attachment.name,
          archiveType: "7z" as const,
          encrypted: true,
          status: passwords.length ? "password-required" as const : "password-not-found" as const,
          extractedCount: 0,
          extractedNames: [],
          note: passwords.length ? "Password candidates did not unlock the archive" : "No password candidate found in message body",
        },
        extracted: [] as AttachmentSnapshot[],
      };
    }

    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "7z" as const,
        encrypted: true,
        status: "extracted" as const,
        extractedCount: extracted.length,
        extractedNames: extracted.map((item) => item.name),
        note: "Archive extracted with a body-derived password",
      },
      extracted,
    };
  } catch (error) {
    return {
      result: {
        attachmentName: attachment.name,
        archiveType: "7z" as const,
        encrypted: true,
        status: "error" as const,
        extractedCount: 0,
        extractedNames: [],
        note: error instanceof Error ? error.message : String(error),
      },
      extracted: [] as AttachmentSnapshot[],
    };
  } finally {
    await cleanup();
  }
}

export async function enrichArchiveAttachments(snapshot: MailSnapshot): Promise<{
  snapshot: MailSnapshot;
  archiveResults: ArchiveProcessingResult[];
}> {
  const passwords = extractPasswordCandidates(snapshot);
  const archiveResults: ArchiveProcessingResult[] = [];
  const extractions: AttachmentSnapshot[] = [];

  for (const attachment of snapshot.attachments) {
    if (attachment.extractedFromArchive) continue;

    if (isZipAttachment(attachment)) {
      const processed = processZipAttachment(attachment, passwords);
      archiveResults.push(processed.result);
      extractions.push(...processed.extracted);
      continue;
    }

    if (is7zAttachment(attachment)) {
      const processed = await process7zAttachment(attachment, passwords);
      archiveResults.push(processed.result);
      extractions.push(...processed.extracted);
    }
  }

  if (!extractions.length) {
    return { snapshot, archiveResults };
  }

  return {
    snapshot: {
      ...snapshot,
      attachments: [...snapshot.attachments, ...extractions],
    },
    archiveResults,
  };
}
