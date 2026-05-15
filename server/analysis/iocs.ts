import AdmZip from "adm-zip";
import jsQR from "jsqr";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AttachmentSnapshot, Ioc, MailSnapshot } from "../types";

export type UrlArtifact = {
  raw: string;
  url: string;
  source:
    | "body-text"
    | "body-html"
    | "body-qr"
    | "attachment-text"
    | "attachment-html"
    | "attachment-qr";
  container?: string;
};

function defangSourceUrl(raw: string) {
  return raw
    .replace(/^hxxps?:\/\//i, (match) => match.replace(/^hxxp/i, "http"))
    .replace(/\[(?:\.|dot)\]/gi, ".")
    .replace(/[\u200b-\u200d]/g, "")
    .replace(/[)\].,;'"'"'">]+$/g, "");
}

<<<<<<< HEAD
function decodeSourceUrl(raw: string) {
  let decoded = defangSourceUrl(raw);

  for (let i = 0; i < 2; i += 1) {
    if (!/%[0-9a-f]{2}/i.test(decoded)) break;
    try {
      const next = decodeURIComponent(decoded);
      if (!next || next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }

  return decoded;
}

function normalizeUrl(raw: string) {
  const cleaned = decodeSourceUrl(raw);
=======
function normalizeUrl(raw: string) {
  const cleaned = defangSourceUrl(raw);
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

  if (!/^(https?:\/\/|www\.)/i.test(cleaned)) {
    return "";
  }

  try {
    const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const url = new URL(withScheme);

    const signatureSuffixes = ["sent", "regards", "thanks", "cheers"];
    const commonTlds = ["com", "net", "org", "cn", "co", "io", "me", "info", "biz", "edu", "gov", "app", "dev", "pro", "cloud", "shop", "xyz"];
    const hostname = url.hostname.toLowerCase();
    for (const tld of commonTlds) {
      for (const suffix of signatureSuffixes) {
        if (hostname.endsWith(`${tld}${suffix}`)) {
          url.hostname = hostname.slice(0, -suffix.length);
          break;
        }
      }
    }

    url.hash = "";
    if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) {
      url.port = "";
    }

    if (url.pathname === "/") {
      url.pathname = "";
    }

    return url.toString().replace(/\/$/, "");
  } catch {
    return cleaned;
  }
}

<<<<<<< HEAD
function extractRawUrlCandidates(raw: string) {
  const decoded = decodeSourceUrl(raw);
  const candidates = [raw];
  const seen = new Set<number>();
  const marker = /(?:https?:\/\/|www\.)/gi;

  for (const match of decoded.matchAll(marker)) {
    const index = match.index ?? -1;
    if (index <= 0 || seen.has(index)) continue;
    seen.add(index);

    const fragment = decoded.slice(index);
    const nested = fragment.match(/^(?:https?:\/\/|www\.)[^\s<>"']+/iu)?.[0];
    if (nested) {
      candidates.push(nested);
    }
  }

  return [...new Set(candidates)];
}

function pushSingleArtifact(
=======
function pushArtifact(
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  artifacts: UrlArtifact[],
  seen: Set<string>,
  raw: string,
  source: UrlArtifact["source"],
  container?: string,
) {
  const normalized = normalizeUrl(raw);
  if (!normalized) return;
<<<<<<< HEAD
  const displayRaw = decodeSourceUrl(raw);
=======
  const displayRaw = defangSourceUrl(raw);
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  const key = `${source}:${container ?? ""}:${normalized}`;
  if (seen.has(key)) return;
  seen.add(key);
  artifacts.push({ raw: displayRaw, url: normalized, source, container });
}

<<<<<<< HEAD
function pushArtifact(
  artifacts: UrlArtifact[],
  seen: Set<string>,
  raw: string,
  source: UrlArtifact["source"],
  container?: string,
) {
  for (const candidate of extractRawUrlCandidates(raw)) {
    pushSingleArtifact(artifacts, seen, candidate, source, container);
  }
}

=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
function extractUrlsFromText(
  text: string,
  source: UrlArtifact["source"],
  artifacts: UrlArtifact[],
  seen: Set<string>,
  container?: string,
) {
  for (const match of text.matchAll(/(?:https?:\/\/|hxxps?:\/\/|www\.)[^\s<>"']+/giu)) {
    pushArtifact(artifacts, seen, match[0], source, container);
  }
}

function extractUrlsFromHtml(
  html: string,
  source: UrlArtifact["source"],
  artifacts: UrlArtifact[],
  seen: Set<string>,
  container?: string,
) {
  for (const match of html.matchAll(/(?:href|data-href|data-url|formaction|action)\s*=\s*["']([^"']+)["']/gi)) {
    pushArtifact(artifacts, seen, match[1], source, container);
  }

  for (const match of html.matchAll(/(?:location(?:\.href)?|window\.location(?:\.href)?|document\.location)\s*=\s*["']([^"']+)["']/gi)) {
    pushArtifact(artifacts, seen, match[1], source, container);
  }

  for (const match of html.matchAll(/window\.open\(\s*["']([^"']+)["']/gi)) {
    pushArtifact(artifacts, seen, match[1], source, container);
  }

  const textOnly = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
  extractUrlsFromText(textOnly, source, artifacts, seen, container);
}

function decodeImageBytes(bytes: Buffer, name = "", contentType = "") {
  const lowerName = name.toLowerCase();
  const lowerType = contentType.toLowerCase();

  try {
    if (lowerType.includes("png") || lowerName.endsWith(".png")) {
      const png = PNG.sync.read(bytes);
      return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
    }

    if (lowerType.includes("jpeg") || lowerType.includes("jpg") || lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
      const jpg = jpeg.decode(bytes, { useTArray: true });
      return { data: new Uint8ClampedArray(jpg.data), width: jpg.width, height: jpg.height };
    }
  } catch {
    return null;
  }

  return null;
}

function decodeImageAttachment(attachment: AttachmentSnapshot) {
  if (!attachment.contentBase64) return null;
  const bytes = Buffer.from(attachment.contentBase64, "base64");
  return decodeImageBytes(bytes, attachment.name, attachment.contentType ?? "");
}

function extractQrFromImageData(image: { data: Uint8ClampedArray; width: number; height: number }) {
  try {
    const qr = jsQR(image.data, image.width, image.height);
    if (!qr?.data) return null;
    return {
      raw: defangSourceUrl(qr.data),
      normalized: normalizeUrl(qr.data),
    };
  } catch {
    return null;
  }
}

function extractQrUrlFromAttachment(attachment: AttachmentSnapshot) {
  const image = decodeImageAttachment(attachment);
  if (!image) return null;
  const qr = extractQrFromImageData(image);
  if (!qr?.normalized) return null;
  return qr;
}

function isHtmlAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  return contentType.includes("html") || attachment.name.toLowerCase().endsWith(".html") || attachment.name.toLowerCase().endsWith(".htm");
}

function isTextAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  return (
    contentType.startsWith("text/") ||
    contentType.includes("message/") ||
    /\.(txt|csv|log|html?|url|eml|xml|json|js|vbs|ps1|bat|cmd|hta)$/i.test(attachment.name.toLowerCase())
  );
}

function isDocxAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  return contentType.includes("wordprocessingml.document") || attachment.name.toLowerCase().endsWith(".docx");
}

function isLegacyDocAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  const lowerName = attachment.name.toLowerCase();
  return (contentType.includes("msword") || lowerName.endsWith(".doc")) && !lowerName.endsWith(".docx");
}

function isPdfAttachment(attachment: AttachmentSnapshot) {
  const contentType = (attachment.contentType ?? "").toLowerCase();
  return contentType.includes("pdf") || attachment.name.toLowerCase().endsWith(".pdf");
}

function extractQrFromDocxAttachment(attachment: AttachmentSnapshot) {
  if (!attachment.contentBase64) return [];
  try {
    const zip = new AdmZip(Buffer.from(attachment.contentBase64, "base64"));
    const entries = zip.getEntries().filter((entry) => !entry.isDirectory && /^word\/media\//i.test(entry.entryName));
    const urls: Array<{ raw: string; normalized: string }> = [];

    for (const entry of entries) {
      const bytes = zip.readFile(entry);
      if (!bytes) continue;
      const image = decodeImageBytes(bytes, entry.entryName);
      if (!image) continue;
      const qr = extractQrFromImageData(image);
      if (qr?.normalized) {
        urls.push(qr);
      }
    }

    return urls;
  } catch {
    return [];
  }
}

class NodeCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    return { canvas, context };
  }

  reset(target: { canvas: { width: number; height: number } }, width: number, height: number) {
    target.canvas.width = width;
    target.canvas.height = height;
  }

  destroy(target: { canvas: { width: number; height: number } | null; context?: unknown | null }) {
    if (target.canvas) {
      target.canvas.width = 0;
      target.canvas.height = 0;
    }
    target.canvas = null;
    target.context = null;
  }
}

async function extractQrFromPdfAttachment(attachment: AttachmentSnapshot) {
  if (!attachment.contentBase64) return [];
  const bytes = Buffer.from(attachment.contentBase64, "base64");

  try {
    const loadingTask = getDocument({ data: new Uint8Array(bytes) });
    const pdf = await loadingTask.promise;
    const canvasFactory = new NodeCanvasFactory();
    const urls: Array<{ raw: string; normalized: string }> = [];

    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 5); pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2.0 });
      const renderTarget = canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));

      await page.render(
        {
          canvas: renderTarget.canvas as unknown as object,
          canvasContext: renderTarget.context as unknown as CanvasRenderingContext2D,
          viewport,
        } as unknown as Parameters<typeof page.render>[0],
      ).promise;

      const imageData = renderTarget.context.getImageData(0, 0, renderTarget.canvas.width, renderTarget.canvas.height);
      const qr = extractQrFromImageData({
        data: new Uint8ClampedArray(imageData.data),
        width: renderTarget.canvas.width,
        height: renderTarget.canvas.height,
      });

      canvasFactory.destroy(renderTarget);

      if (qr?.normalized) {
        urls.push(qr);
      }
    }

    await pdf.destroy();
    return urls;
  } catch {
    return [];
  }
}

function escapePowerShellSingleQuoted(value: string) {
  return value.replace(/'/g, "''");
}

function runPowerShell(command: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command],
      {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk ?? "");
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderr.trim() || `PowerShell exited with code ${code}`));
    });
  });
}

async function collectFiles(root: string) {
  const files: string[] = [];
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath)));
      continue;
    }
    files.push(fullPath);
  }
  return files;
}

async function exportLegacyDocToHtml(attachment: AttachmentSnapshot) {
  if (!attachment.contentBase64) return null;

  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "phish-doc-"));
  const inputPath = path.join(tempRoot, attachment.name);
  const htmlPath = path.join(tempRoot, "converted.html");

  await fs.writeFile(inputPath, Buffer.from(attachment.contentBase64, "base64"));

  const ps = [
    `$inputPath='${escapePowerShellSingleQuoted(inputPath)}'`,
    `$outputPath='${escapePowerShellSingleQuoted(htmlPath)}'`,
    "$word=$null",
    "$doc=$null",
    "try {",
    "  $word=New-Object -ComObject Word.Application",
    "  $word.Visible=$false",
    "  $word.DisplayAlerts=0",
    "  $doc=$word.Documents.Open($inputPath, $false, $true)",
    "  $doc.SaveAs([ref]$outputPath, [ref]10)",
    "} finally {",
    "  if ($doc -ne $null) { try { $doc.Close(0) } catch {} }",
    "  if ($word -ne $null) { try { $word.Quit() } catch {} }",
    "}",
  ].join("; ");

  try {
    await runPowerShell(ps);
    return {
      tempRoot,
      htmlPath,
      assetsDir: path.join(tempRoot, "converted_files"),
    };
  } catch {
    await fs.rm(tempRoot, { recursive: true, force: true });
    return null;
  }
}

async function extractArtifactsFromLegacyDocAttachment(
  attachment: AttachmentSnapshot,
  artifacts: UrlArtifact[],
  seen: Set<string>,
) {
  const exported = await exportLegacyDocToHtml(attachment);
  if (!exported) return;

  try {
    const html = await fs.readFile(exported.htmlPath, "utf8");
    extractUrlsFromHtml(html, "attachment-html", artifacts, seen, attachment.name);

    try {
      const files = await collectFiles(exported.assetsDir);
      for (const filePath of files) {
        const bytes = await fs.readFile(filePath);
        const image = decodeImageBytes(bytes, filePath);
        if (!image) continue;

        const qr = extractQrFromImageData(image);
        if (!qr?.normalized) continue;

        const key = `attachment-qr:${attachment.name}:${qr.normalized}`;
        if (seen.has(key)) continue;
        seen.add(key);
        artifacts.push({
          raw: qr.raw,
          url: qr.normalized,
          source: "attachment-qr",
          container: attachment.name,
        });
      }
    } catch {
      // Ignore missing or unreadable export asset folders.
    }
  } finally {
    await fs.rm(exported.tempRoot, { recursive: true, force: true });
  }
}

export function extractUrlArtifacts(snapshot: MailSnapshot): UrlArtifact[] {
  const artifacts: UrlArtifact[] = [];
  const seen = new Set<string>();

  extractUrlsFromText(snapshot.bodyText, "body-text", artifacts, seen);
  extractUrlsFromHtml(snapshot.bodyHtml, "body-html", artifacts, seen);

  for (const image of snapshot.inlineImages ?? []) {
    const qr = extractQrUrlFromAttachment(image);
    if (qr?.normalized) {
      pushArtifact(artifacts, seen, qr.raw, "body-qr", image.name);
    }
  }

  for (const attachment of snapshot.attachments) {
    if (attachment.contentText && isTextAttachment(attachment)) {
      extractUrlsFromText(attachment.contentText, "attachment-text", artifacts, seen, attachment.name);
      if (isHtmlAttachment(attachment)) {
        extractUrlsFromHtml(attachment.contentText, "attachment-html", artifacts, seen, attachment.name);
      }
    }

    const imageQr = extractQrUrlFromAttachment(attachment);
    if (imageQr?.normalized) {
      pushArtifact(artifacts, seen, imageQr.raw, "attachment-qr", attachment.name);
    }
  }

  return artifacts;
}

export async function extractUrlArtifactsAsync(snapshot: MailSnapshot): Promise<UrlArtifact[]> {
  const artifacts = extractUrlArtifacts(snapshot);
  const seen = new Set(artifacts.map((item) => `${item.source}:${item.container ?? ""}:${item.url}`));

  for (const attachment of snapshot.attachments) {
    if (isLegacyDocAttachment(attachment)) {
      await extractArtifactsFromLegacyDocAttachment(attachment, artifacts, seen);
    }

    if (isDocxAttachment(attachment)) {
      for (const qr of extractQrFromDocxAttachment(attachment)) {
        if (qr.normalized) {
          const key = `attachment-qr:${attachment.name}:${qr.normalized}`;
          if (seen.has(key)) continue;
          seen.add(key);
          artifacts.push({
            raw: qr.raw,
            url: qr.normalized,
            source: "attachment-qr",
            container: attachment.name,
          });
        }
      }
    }

    if (isPdfAttachment(attachment)) {
      const pdfQrs = await extractQrFromPdfAttachment(attachment);
      for (const qr of pdfQrs) {
        if (qr.normalized) {
          const key = `attachment-qr:${attachment.name}:${qr.normalized}`;
          if (seen.has(key)) continue;
          seen.add(key);
          artifacts.push({
            raw: qr.raw,
            url: qr.normalized,
            source: "attachment-qr",
            container: attachment.name,
          });
        }
      }
    }
  }

  return artifacts;
}

export function extractUrls(snapshot: MailSnapshot): string[] {
  return [...new Set(extractUrlArtifacts(snapshot).map((item) => item.url))];
}

export async function extractUrlsAsync(snapshot: MailSnapshot): Promise<string[]> {
  return [...new Set((await extractUrlArtifactsAsync(snapshot)).map((item) => item.url))];
}

<<<<<<< HEAD
function extractHostnameFromUrl(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function buildIndicators(input: {
  urls: string[];
  urlHostDomains?: string[];
=======
export function buildIndicators(input: {
  urls: string[];
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  routerIps: string[];
  routerDomains?: string[];
  headerFromDomains: string[];
  mailFromDomains: string[];
  attachmentHashes: string[];
}): Ioc[] {
  const indicators: Ioc[] = [];
<<<<<<< HEAD
  const urlDomains = input.urlHostDomains ?? [...new Set(input.urls.map(extractHostnameFromUrl).filter(Boolean))];

  for (const value of input.urls) indicators.push({ kind: "url", value, source: "body" });
  for (const value of urlDomains) indicators.push({ kind: "domain", value, source: "url-host" });
=======

  for (const value of input.urls) indicators.push({ kind: "url", value, source: "body" });
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  for (const value of input.routerIps) indicators.push({ kind: "ip", value, source: "received" });
  for (const value of input.routerDomains ?? []) indicators.push({ kind: "domain", value, source: "received-rdns" });
  for (const value of input.headerFromDomains) indicators.push({ kind: "domain", value, source: "from" });
  for (const value of input.mailFromDomains) indicators.push({ kind: "domain", value, source: "mail-from" });
  for (const value of input.attachmentHashes) indicators.push({ kind: "file", value, source: "attachment-hash" });

  const seen = new Set<string>();
  return indicators.filter((ioc) => {
    const key = `${ioc.kind}:${ioc.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
