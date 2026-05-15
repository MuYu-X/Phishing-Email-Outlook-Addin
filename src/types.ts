export type AttachmentKind = "base64" | "url" | "eml" | "msg" | "icalendar" | "unknown";

export type AttachmentSnapshot = {
  id: string;
  name: string;
  size?: number;
  contentType?: string;
  kind: AttachmentKind;
  sha256?: string;
  contentBase64?: string;
  contentText?: string;
  isItemAttachment?: boolean;
  extractedFromArchive?: string;
  archiveEncrypted?: boolean;
};

export type MailSnapshot = {
  subject: string;
  sender: string;
  bodyHtml: string;
  bodyText: string;
  rawHeaders: string;
  attachments: AttachmentSnapshot[];
  inlineImages?: AttachmentSnapshot[];
  messageId?: string;
  receivedAt: string;
  source: "current-item" | "attached-email";
  reportedAttachmentName?: string;
};

export type IocKind = "url" | "ip" | "domain" | "file";

export type Ioc = {
  kind: IocKind;
  value: string;
  source: string;
};
