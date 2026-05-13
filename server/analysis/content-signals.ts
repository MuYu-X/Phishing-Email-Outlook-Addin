import type { MailSnapshot } from "../types";

export type HomographFinding = {
  source: string;
  value: string;
  reasons: string[];
};

export type HtmlSmugglingFinding = {
  reason: string;
  evidence?: string;
};

export type HiddenStyleFinding = {
  reason: string;
  evidence?: string;
};

export type ContentSignals = {
  homograph: {
    findings: HomographFinding[];
  };
  htmlSmuggling: {
    findings: HtmlSmugglingFinding[];
  };
  hiddenContent: {
    zeroWidthCount: number;
    zeroWidthExamples: string[];
    hiddenStyleFindings: HiddenStyleFinding[];
  };
};

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

function normalizeDomain(value: string) {
  return value.trim().toLowerCase().replace(/^\.+|\.+$/g, "");
}

function getHostnameFromUrl(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function classifyCharScript(char: string) {
  if (/[A-Za-z]/.test(char)) return "latin";
  if (/[\u0400-\u04FF]/.test(char)) return "cyrillic";
  if (/[\u0370-\u03FF]/.test(char)) return "greek";
  if (/\d|-/.test(char)) return "common";
  if (/[\u0000-\u007F]/.test(char)) return "ascii-other";
  return "other";
}

function labelScriptReasons(label: string) {
  const reasons: string[] = [];
  if (label.startsWith("xn--")) {
    reasons.push("punycode-label");
  }
  if (/[^\x00-\x7F]/.test(label)) {
    reasons.push("non-ascii-domain");
  }

  const scripts = new Set<string>();
  for (const char of label) {
    const script = classifyCharScript(char);
    if (script === "latin" || script === "cyrillic" || script === "greek") {
      scripts.add(script);
    }
  }

  if (scripts.size > 1) {
    reasons.push(`mixed-script-label:${[...scripts].join("+")}`);
  }

  return reasons;
}

function detectHomographDomain(domain: string) {
  const normalized = normalizeDomain(domain);
  if (!normalized) return [];

  const reasons = normalized
    .split(".")
    .flatMap(labelScriptReasons);

  return unique(reasons);
}

function snippetAround(text: string, index: number, radius = 20) {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + radius);
  return text
    .slice(start, end)
    .replace(/\r?\n/g, " ")
    .replace(/[\u200B\u200C\u200D\u2060\uFEFF]/g, "[ZW]");
}

function collectZeroWidthExamples(text: string) {
  const examples: string[] = [];
  const pattern = /[\u200B\u200C\u200D\u2060\uFEFF]/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) && examples.length < 3) {
    examples.push(snippetAround(text, match.index));
  }

  return examples;
}

function normalizeColor(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

function findStyleValue(style: string, property: string) {
  const match = style.match(new RegExp(`${property}\\s*:\\s*([^;]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

function detectHiddenStyleFindings(html: string) {
  const findings: HiddenStyleFinding[] = [];
  const styleAttrs = [...html.matchAll(/style\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]);

  for (const style of styleAttrs) {
    const lower = style.toLowerCase();

    if (/display\s*:\s*none/.test(lower)) {
      findings.push({ reason: "display-none", evidence: style });
    }
    if (/visibility\s*:\s*hidden/.test(lower)) {
      findings.push({ reason: "visibility-hidden", evidence: style });
    }
    if (/opacity\s*:\s*0(?:[;)]|$)/.test(lower)) {
      findings.push({ reason: "opacity-zero", evidence: style });
    }
    if (/font-size\s*:\s*0(?:px|em|rem|pt|%|)(?:[;)]|$)/.test(lower)) {
      findings.push({ reason: "font-size-zero", evidence: style });
    }
    if (/text-indent\s*:\s*-\d{3,}px/.test(lower)) {
      findings.push({ reason: "offscreen-text-indent", evidence: style });
    }

    const color = normalizeColor(findStyleValue(style, "color"));
    const background =
      normalizeColor(findStyleValue(style, "background-color")) ||
      normalizeColor(findStyleValue(style, "background"));
    if (color && background && color === background) {
      findings.push({ reason: "same-foreground-background-color", evidence: style });
    }
  }

  return findings.slice(0, 10);
}

function detectHtmlSmuggling(html: string) {
  const findings: HtmlSmugglingFinding[] = [];
  const rules: Array<{ reason: string; pattern: RegExp }> = [
    { reason: "large-base64-string", pattern: /[A-Za-z0-9+/]{200,}={0,2}/ },
    { reason: "javascript-atob", pattern: /\batob\s*\(/i },
    { reason: "javascript-btoa", pattern: /\bbtoa\s*\(/i },
    { reason: "blob-construction", pattern: /\bnew\s+Blob\s*\(|\bBlob\s*\(/i },
    { reason: "object-url-creation", pattern: /\bURL\.createObjectURL\s*\(/i },
    { reason: "forced-download-attribute", pattern: /\bdownload\s*=/i },
    { reason: "anchor-click-trigger", pattern: /createElement\s*\(\s*["']a["']\s*\).*?\.click\s*\(/is },
    { reason: "ms-save-blob", pattern: /\bmsSaveBlob\b/i },
    { reason: "binary-buffer-usage", pattern: /\bUint8Array\s*\(|\bArrayBuffer\s*\(/i },
    { reason: "data-uri-download", pattern: /data:(?:application|octet-stream)[^"'\s>]*/i },
  ];

  for (const rule of rules) {
    const match = html.match(rule.pattern);
    if (!match) continue;
    findings.push({
      reason: rule.reason,
      evidence: match[0].slice(0, 160),
    });
  }

  return findings;
}

export function analyzeContentSignals(input: {
  snapshot: MailSnapshot;
  headerFromDomains: string[];
  mailFromDomains: string[];
  firstHopRdns?: string | null;
  urls: string[];
}): ContentSignals {
  const homographCandidates = [
    ...input.headerFromDomains.map((value) => ({ source: "header-from-domain", value })),
    ...input.mailFromDomains.map((value) => ({ source: "mail-from-domain", value })),
    ...(input.firstHopRdns ? [{ source: "first-hop-rdns", value: input.firstHopRdns }] : []),
    ...unique(input.urls.map(getHostnameFromUrl).filter(Boolean)).map((value) => ({ source: "url-host", value })),
  ];

  const homographFindings = homographCandidates
    .map((item) => {
      const reasons = detectHomographDomain(item.value);
      return reasons.length ? { ...item, reasons } : null;
    })
    .filter((item): item is HomographFinding => Boolean(item));

  const zeroWidthMatches = input.snapshot.bodyText.match(/[\u200B\u200C\u200D\u2060\uFEFF]/g) ?? [];
  const htmlSmugglingFindings = detectHtmlSmuggling(input.snapshot.bodyHtml);
  const hiddenStyleFindings = detectHiddenStyleFindings(input.snapshot.bodyHtml);

  return {
    homograph: {
      findings: homographFindings,
    },
    htmlSmuggling: {
      findings: htmlSmugglingFindings,
    },
    hiddenContent: {
      zeroWidthCount: zeroWidthMatches.length,
      zeroWidthExamples: collectZeroWidthExamples(input.snapshot.bodyText),
      hiddenStyleFindings,
    },
  };
}
