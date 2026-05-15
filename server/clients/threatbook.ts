import type { Ioc } from "../types";

type ThreatBookVerdict = "malicious" | "suspicious" | "clean" | "unknown" | "skipped" | "error";

export type ThreatBookResult = {
  provider: "threatbook";
  indicator: Ioc;
  verdict: ThreatBookVerdict;
  labels: string[];
  responseCode?: number;
  verboseMsg?: string;
  raw?: unknown;
};

const IP_REPUTATION_URL = "https://api.threatbook.cn/v3/scene/ip_reputation";
const DNS_URL = "https://api.threatbook.cn/v3/scene/dns";

function extractHostname(value: string) {
  try {
    if (/^https?:\/\//i.test(value)) {
      return new URL(value).hostname;
    }

    if (/^www\./i.test(value)) {
      return new URL(`https://${value}`).hostname;
    }

    return null;
  } catch {
    return null;
  }
}

function buildLookup(indicator: Ioc) {
  if (indicator.kind === "ip") {
    return {
      endpoint: IP_REPUTATION_URL,
      resource: indicator.value,
      lookupType: "ip",
    } as const;
  }

  if (indicator.kind === "domain") {
    return {
      endpoint: DNS_URL,
      resource: indicator.value,
      lookupType: "domain",
    } as const;
  }

  if (indicator.kind === "url") {
    const hostname = extractHostname(indicator.value);
    if (!hostname) return null;

    return {
      endpoint: DNS_URL,
      resource: hostname,
      lookupType: "url-host",
    } as const;
  }

  return null;
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") {
    return value.trim() ? [value.trim()] : [];
  }

  if (Array.isArray(value)) {
    return value.flatMap(collectStrings);
  }

  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap(collectStrings);
  }

  return [];
}

function extractData(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};
  const root = payload as Record<string, unknown>;
  const data = root.data;
  if (!data || typeof data !== "object") return root;

  const dataObject = data as Record<string, unknown>;
  const nestedValues = Object.values(dataObject).filter(
    (value): value is Record<string, unknown> => Boolean(value) && typeof value === "object",
  );
  return nestedValues.length === 1 ? nestedValues[0] : dataObject;
}

function readResponseMeta(payload: unknown) {
  if (!payload || typeof payload !== "object") return {};
  const root = payload as Record<string, unknown>;
  const responseCode = typeof root.response_code === "number" ? root.response_code : Number(root.response_code);
  const verboseMsg = typeof root.verbose_msg === "string" ? root.verbose_msg : undefined;
  return {
    responseCode: Number.isFinite(responseCode) ? responseCode : undefined,
    verboseMsg,
  };
}

function extractLabels(payload: unknown): string[] {
  const data = extractData(payload);
  const labels = [
    ...collectStrings(data.labels),
    ...collectStrings(data.intel_labels),
    ...collectStrings(data.threat_types),
    ...collectStrings(data.tags),
    ...collectStrings(data.tag_categories),
    ...collectStrings(data.judgments),
    ...collectStrings(data.judgements),
    ...collectStrings(data.family),
    ...collectStrings(data.threat_actor),
    ...collectStrings(data.verdict),
    ...collectStrings(data.severity),
  ];
  return [...new Set(labels.filter(Boolean))];
}

function inferVerdict(payload: unknown, labels: string[]): ThreatBookVerdict {
  const data = extractData(payload);
  const candidates = [
    ...collectStrings(data.is_malicious),
    ...collectStrings(data.severity),
    ...collectStrings(data.confidence_level),
    ...collectStrings(data.threat_level),
    ...collectStrings(data.status),
    ...collectStrings(data.verdict),
    ...collectStrings(data.judgments),
    ...collectStrings(data.judgements),
    ...labels,
  ]
    .join(" ")
    .toLowerCase();

  if (
    candidates.includes("true") ||
    candidates.includes("malicious") ||
    candidates.includes("\u6076\u610f") ||
    candidates.includes("critical") ||
    candidates.includes("high")
  ) {
    return "malicious";
  }
  if (candidates.includes("suspicious") || candidates.includes("\u53ef\u7591") || candidates.includes("medium")) {
    return "suspicious";
  }
  if (
    candidates.includes("false") ||
    candidates.includes("clean") ||
    candidates.includes("benign") ||
    candidates.includes("\u5b89\u5168") ||
    candidates.includes("low") ||
    candidates.includes("info") ||
    candidates.includes("whitelist")
  ) {
    return "clean";
  }
  return "unknown";
}

export async function queryThreatBook(
  indicator: Ioc,
  options: {
    apiKey?: string;
  },
): Promise<ThreatBookResult> {
  const { apiKey } = options;

  if (!apiKey) {
    return {
      provider: "threatbook",
      indicator,
      verdict: "skipped",
      labels: [],
      responseCode: undefined,
      verboseMsg: "Missing THREATBOOK_API_KEY",
      raw: { reason: "Missing THREATBOOK_API_KEY" },
    };
  }

  const lookup = buildLookup(indicator);
  if (!lookup) {
    return {
      provider: "threatbook",
      indicator,
      verdict: "skipped",
      labels: [],
      responseCode: undefined,
      verboseMsg: `No ThreatBook endpoint configured for IOC kind ${indicator.kind}`,
      raw: { reason: `No ThreatBook endpoint configured for IOC kind ${indicator.kind}` },
    };
  }

  const url = new URL(lookup.endpoint);
  url.searchParams.set("apikey", apiKey);
  url.searchParams.set("resource", lookup.resource);
  url.searchParams.set("lang", "en");

  const response = await fetch(url.toString(), {
    method: "GET",
  });

  const rawText = await response.text();
  if (!response.ok) {
    return {
      provider: "threatbook",
      indicator,
      verdict: "error",
      labels: [],
      responseCode: response.status,
      verboseMsg: "HTTP error",
      raw: {
        endpoint: lookup.endpoint,
        lookupType: lookup.lookupType,
        lookupValue: lookup.resource,
        status: response.status,
        body: rawText.slice(0, 500),
      },
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return {
      provider: "threatbook",
      indicator,
      verdict: "error",
      labels: [],
      responseCode: response.status,
      verboseMsg: "ThreatBook returned non-JSON",
      raw: {
        endpoint: lookup.endpoint,
        lookupType: lookup.lookupType,
        lookupValue: lookup.resource,
        reason: "ThreatBook returned non-JSON",
        body: rawText.slice(0, 500),
      },
    };
  }

  const responseCode = typeof json === "object" && json !== null ? (json as Record<string, unknown>).response_code : undefined;
  if (responseCode !== undefined && Number(responseCode) !== 0) {
    return {
      provider: "threatbook",
      indicator,
      verdict: "error",
      labels: [],
      raw: {
        endpoint: lookup.endpoint,
        lookupType: lookup.lookupType,
        lookupValue: lookup.resource,
        reason: "ThreatBook response_code is non-zero",
        response: json,
      },
    };
  }

  const meta = readResponseMeta(json);
  if (meta.responseCode !== undefined && meta.responseCode !== 0) {
    return {
      provider: "threatbook",
      indicator,
      verdict: "error",
      labels: [],
      responseCode: meta.responseCode,
      verboseMsg: meta.verboseMsg,
      raw: {
        endpoint: lookup.endpoint,
        lookupType: lookup.lookupType,
        lookupValue: lookup.resource,
        reason: "ThreatBook response_code is non-zero",
        response: json,
      },
    };
  }

  const labels = extractLabels(json);

  return {
    provider: "threatbook",
    indicator,
    verdict: inferVerdict(json, labels),
    labels,
    responseCode: meta.responseCode,
    verboseMsg: meta.verboseMsg,
    raw: {
      endpoint: lookup.endpoint,
      lookupType: lookup.lookupType,
      lookupValue: lookup.resource,
      response: json,
    },
  };
}
