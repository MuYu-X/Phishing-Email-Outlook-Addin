import { sha256HexFromBase64, sha256HexFromString } from "./hash";
import type { AttachmentSnapshot, MailSnapshot } from "../types";

function getCurrentItem() {
  const item = Office.context.mailbox.item;
  if (!item) {
    throw new Error("No Outlook message is currently selected");
  }
  return item;
}

function promisify<T>(fn: (callback: (result: Office.AsyncResult<T>) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    fn((result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value);
      } else {
        reject(new Error(result.error?.message ?? "Office.js request failed"));
      }
    });
  });
}

function getBody(format: Office.CoercionType): Promise<string> {
  const item = getCurrentItem();
  return promisify((callback) => item.body.getAsync(format, callback));
}

function getAllInternetHeaders(): Promise<string> {
  const item = getCurrentItem() as Office.MessageRead;
  return promisify((callback) => item.getAllInternetHeadersAsync(callback));
}

function getAttachments(): Promise<Office.AttachmentDetails[]> {
  const item = getCurrentItem() as Office.MessageRead;
  return Promise.resolve((item.attachments ?? []) as Office.AttachmentDetails[]);
}

function getAttachmentContent(attachmentId: string): Promise<Office.AttachmentContent> {
  const item = getCurrentItem();
  return new Promise((resolve, reject) => {
    item.getAttachmentContentAsync(attachmentId, (result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value);
      } else {
        reject(new Error(result.error?.message ?? "Failed to get attachment content"));
      }
    });
  });
}

function attachmentExtension(detail: Office.AttachmentDetails) {
  const lowerName = detail.name.toLowerCase();
  if (lowerName.endsWith(".eml")) return "eml";
  if (lowerName.endsWith(".msg")) return "msg";
  if (lowerName.endsWith(".ics")) return "icalendar";
  return "";
}

async function buildAttachmentSnapshot(detail: Office.AttachmentDetails): Promise<AttachmentSnapshot> {
  try {
    const content = await getAttachmentContent(detail.id);
    let sha256 = "";
    const format = String(content.format).toLowerCase();
    const extension = attachmentExtension(detail);
    const isItemAttachment = String(detail.attachmentType).toLowerCase().includes("item");

    if (format.includes("base64")) {
      sha256 = await sha256HexFromBase64(content.content);
    } else {
      sha256 = await sha256HexFromString(content.content);
    }

    return {
      id: detail.id,
      name: detail.name,
      size: detail.size,
      contentType: detail.contentType,
      kind: extension || (format.includes("base64")
        ? "base64"
        : format.includes("eml")
          ? "eml"
          : format.includes("ical")
            ? "icalendar"
            : format.includes("url")
              ? "url"
              : "unknown"),
      sha256,
      contentBase64: format.includes("base64") ? content.content : undefined,
      contentText: !format.includes("base64") ? content.content : undefined,
      isItemAttachment,
    };
  } catch {
    return {
      id: detail.id,
      name: detail.name,
      size: detail.size,
      contentType: detail.contentType,
      kind: "unknown",
      isItemAttachment: String(detail.attachmentType).toLowerCase().includes("item"),
    };
  }
}

function isInlineImage(detail: Office.AttachmentDetails) {
  const contentType = (detail.contentType ?? "").toLowerCase();
  const lowerName = detail.name.toLowerCase();
  return contentType.startsWith("image/") || /\.(png|jpe?g|gif|bmp|webp)$/i.test(lowerName);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatSummaryHtml(summary?: string) {
  if (!summary) {
    return "No analysis summary available.";
  }

  return summary
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return "<div style=\"height:8px\"></div>";
      }

      if (!trimmed.startsWith("-") && trimmed.endsWith(":")) {
        return `<h3 style="margin:18px 0 8px;font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.35;">${escapeHtml(trimmed.slice(0, -1))}</h3>`;
      }

      const escaped = escapeHtml(line);
      const bolded = escaped.replace(/^(\s*(?:-\s+)?.*?:)/, "<strong>$1</strong>");
      return `<div>${bolded}</div>`;
    })
    .join("");
}

function buildSocReportBody(input: {
  summary?: string;
  subject?: string;
  sender?: string;
}) {
  const lines = formatSummaryHtml(input.summary);

  return [
    "<p>User reported this email to SOC. The original message is attached for investigation.</p>",
    "<h2 style=\"margin:0 0 12px;font-family:Segoe UI,Arial,sans-serif;font-size:18px;line-height:1.35;\">Analysis Summary</h2>",
    `<div style="font-family: Consolas, monospace; white-space: normal;">${lines}</div>`,
  ].join("");
}

export function reportCurrentMailToSoc(
  socAddress: string,
  options?: {
    summary?: string;
    sender?: string;
  },
): Promise<void> {
  const trimmed = socAddress.trim();
  if (!trimmed) {
    throw new Error("SOC mailbox is required");
  }

  const item = getCurrentItem() as Office.MessageRead & {
    subject?: string;
    itemId?: string;
  };

  if (!item.itemId) {
    throw new Error("Current message ID is unavailable");
  }

  return new Promise((resolve, reject) => {
    Office.context.mailbox.displayNewMessageFormAsync(
      {
        toRecipients: [trimmed],
        subject: `[User Reported] ${item.subject ?? ""}`.trim(),
        htmlBody: buildSocReportBody({
          summary: options?.summary,
          subject: item.subject,
          sender: options?.sender,
        }),
        attachments: [
          {
            type: Office.MailboxEnums.AttachmentType.Item,
            name: item.subject || "Reported message",
            itemId: item.itemId,
          },
        ],
      },
      (result) => {
        if (result.status === Office.AsyncResultStatus.Succeeded) {
          resolve();
        } else {
          reject(new Error(result.error?.message ?? "Failed to open report draft"));
        }
      },
    );
  });
}

function toMailSnapshot(
  item: Office.MessageRead & {
    subject?: string;
    from?: { displayName?: string; emailAddress?: string };
    itemId?: string;
  },
  input: {
    bodyHtml: string;
    bodyText: string;
    rawHeaders: string;
    attachments: AttachmentSnapshot[];
    inlineImages?: AttachmentSnapshot[];
    source: "current-item" | "attached-email";
    reportedAttachmentName?: string;
  },
): MailSnapshot {
  return {
    subject: item.subject ?? "",
    sender: item.from?.emailAddress ?? item.from?.displayName ?? "",
    bodyHtml: input.bodyHtml,
    bodyText: input.bodyText,
    rawHeaders: input.rawHeaders,
    attachments: input.attachments,
    inlineImages: input.inlineImages ?? [],
    messageId: item.itemId,
    receivedAt: new Date().toISOString(),
    source: input.source,
    reportedAttachmentName: input.reportedAttachmentName,
  };
}

export async function collectCurrentMailSnapshot(): Promise<MailSnapshot> {
  const item = getCurrentItem() as Office.MessageRead & {
    subject?: string;
    from?: { displayName?: string; emailAddress?: string };
    itemId?: string;
  };

  const [bodyHtml, bodyText, rawHeaders, attachments] = await Promise.all([
    getBody(Office.CoercionType.Html),
    getBody(Office.CoercionType.Text),
    getAllInternetHeaders(),
    getAttachments(),
  ]);

  const attachmentSnapshots = await Promise.all(attachments.map(buildAttachmentSnapshot));
  const inlineImages = attachmentSnapshots.filter((attachment, index) => isInlineImage(attachments[index]));
  const regularAttachments = attachmentSnapshots.filter((attachment, index) => !isInlineImage(attachments[index]));

  return toMailSnapshot(item, {
    bodyHtml,
    bodyText,
    rawHeaders,
    attachments: regularAttachments,
    inlineImages,
    source: "current-item",
  });
}
