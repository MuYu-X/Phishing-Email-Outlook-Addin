import type { UrlArtifact } from "./iocs";

export type LinkChain = {
  original: string;
  normalizedOriginal: string;
  wrapperProvider?: string;
  embeddedTarget?: string;
  httpRedirectChain: string[];
  clientSideRedirectDetected: boolean;
  clientSideRedirectTarget?: string;
  clientSideRedirectMethod?: "meta-refresh" | "js-location" | "js-replace" | "js-open" | "js-atob";
  finalTarget?: string;
  trackingIndicators: string[];
  riskFlags: string[];
  notes: string[];
};

const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 256 * 1024;

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

function safeNormalizeUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) {
      url.port = "";
    }
    if (url.pathname === "/") {
      url.pathname = "";
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim();
  }
}

function extractWrapperProvider(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    if (hostname === "secure-web.cisco.com") return "cisco";
  } catch {
    // ignore
  }
  return undefined;
}

function decodeMaybeUrl(value: string) {
  try {
    const decoded = decodeURIComponent(value);
    return /^https?:\/\//i.test(decoded) ? safeNormalizeUrl(decoded) : "";
  } catch {
    return "";
  }
}

function extractEmbeddedTarget(value: string) {
  try {
    const url = new URL(value);

    if (url.hostname.toLowerCase() === "secure-web.cisco.com") {
      const match = value.match(/https?%3A%2F%2F[^#\s]+/i);
      if (match) {
        return decodeMaybeUrl(match[0]);
      }
    }

    for (const key of ["url", "target", "dest", "destination", "redirect", "redir"]) {
      const candidate = url.searchParams.get(key);
      if (!candidate) continue;
      const normalized = /^https?:\/\//i.test(candidate) ? safeNormalizeUrl(candidate) : decodeMaybeUrl(candidate);
      if (normalized) return normalized;
    }

    for (const segment of url.pathname.split("/")) {
      const normalized = decodeMaybeUrl(segment);
      if (normalized) return normalized;
    }
  } catch {
    // ignore
  }

  return undefined;
}

function decodeHexAscii(value: string) {
  if (!/^[a-f0-9]+$/i.test(value) || value.length % 2 !== 0) return "";
  try {
    return Buffer.from(value, "hex").toString("utf8");
  } catch {
    return "";
  }
}

function extractTrackingIndicators(value: string) {
  const indicators: string[] = [];
  const fragmentIndex = value.indexOf("#");
  if (fragmentIndex >= 0) {
    indicators.push("fragment-present");
    const fragment = value.slice(fragmentIndex + 1);
    for (const match of fragment.matchAll(/[a-f0-9]{20,}/gi)) {
      const decoded = decodeHexAscii(match[0]);
      if (decoded.includes("@")) {
        indicators.push(`recipient-email-hex:${decoded}`);
      }
    }
  }
  return unique(indicators);
}

async function readHtml(response: Response) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/html")) return "";
  const text = await response.text();
  return text.slice(0, MAX_HTML_BYTES);
}

async function resolveHttpRedirects(startUrl: string) {
  const visited: string[] = [];
  let current = startUrl;
  let html = "";
  const notes: string[] = [];

  for (let i = 0; i < MAX_REDIRECTS; i += 1) {
    try {
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) OutlookAddinAnalyzer/1.0",
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          notes.push(`redirect-without-location:${response.status}`);
          break;
        }
        const nextUrl = safeNormalizeUrl(new URL(location, current).toString());
        if (nextUrl === current) {
          notes.push("redirect-loop-self");
          break;
        }
        if (visited.includes(nextUrl)) {
          notes.push("redirect-loop-detected");
          break;
        }
        visited.push(nextUrl);
        current = nextUrl;
        continue;
      }

      html = await readHtml(response);
      break;
    } catch (error) {
      notes.push(`fetch-error:${error instanceof Error ? error.message : String(error)}`);
      break;
    }
  }

  return {
    httpRedirectChain: visited,
    lastUrl: visited[visited.length - 1] ?? startUrl,
    html,
    notes,
  };
}

function resolveRelativeTarget(baseUrl: string, target: string) {
  try {
    return safeNormalizeUrl(new URL(target, baseUrl).toString());
  } catch {
    return "";
  }
}

function decodeBase64ToUrl(value: string) {
  try {
    const decoded = Buffer.from(value, "base64").toString("utf8").trim();
    return /^https?:\/\//i.test(decoded) ? safeNormalizeUrl(decoded) : "";
  } catch {
    return "";
  }
}

function detectClientSideRedirect(baseUrl: string, html: string) {
  const checks: Array<{
    method: LinkChain["clientSideRedirectMethod"];
    pattern: RegExp;
  }> = [
    { method: "meta-refresh", pattern: /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'>]+)["']/i },
    { method: "js-location", pattern: /(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i },
    { method: "js-replace", pattern: /location\.replace\(\s*["']([^"']+)["']\s*\)/i },
    { method: "js-open", pattern: /window\.open\(\s*["']([^"']+)["']/i },
    { method: "js-atob", pattern: /atob\(\s*["']([A-Za-z0-9+/=]{12,})["']\s*\)/i },
  ];

  for (const check of checks) {
    const match = html.match(check.pattern);
    if (!match?.[1]) continue;
    const candidate =
      check.method === "js-atob"
        ? decodeBase64ToUrl(match[1])
        : resolveRelativeTarget(baseUrl, match[1].trim());
    if (!candidate) continue;
    return {
      detected: true,
      target: candidate,
      method: check.method,
    };
  }

  for (const match of html.matchAll(/[A-Za-z0-9+/=]{24,}/g)) {
    const candidate = decodeBase64ToUrl(match[0]);
    if (candidate) {
      return {
        detected: true,
        target: candidate,
        method: "js-atob" as const,
      };
    }
  }

  return {
    detected: false,
    target: undefined,
    method: undefined,
  };
}

function extractHostname(value?: string) {
  if (!value) return "";
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function buildRiskFlags(input: {
  wrapperProvider?: string;
  embeddedTarget?: string;
  httpRedirectChain: string[];
  clientSideRedirectTarget?: string;
  trackingIndicators: string[];
  finalTarget?: string;
  normalizedOriginal: string;
}) {
  const flags: string[] = [];

  if (input.wrapperProvider) {
    flags.push("secure-email-gateway-wrapper");
  }
  if (input.embeddedTarget) {
    flags.push("embedded-target");
  }
  if (input.httpRedirectChain.length) {
    flags.push("http-redirect-chain");
  }
  if (input.clientSideRedirectTarget) {
    flags.push("client-side-redirect");
    flags.push("intermediate-redirect-page");
  }
  if (input.trackingIndicators.length) {
    flags.push("tracking-indicators-present");
  }

  const originalHost = extractHostname(input.normalizedOriginal);
  const finalHost = extractHostname(input.finalTarget);
  if (originalHost && finalHost && originalHost !== finalHost) {
    flags.push("final-host-differs-from-original");
  }

  const stageCount = [
    input.embeddedTarget ? 1 : 0,
    input.httpRedirectChain.length ? 1 : 0,
    input.clientSideRedirectTarget ? 1 : 0,
  ].reduce((acc, value) => acc + value, 0);
  if (stageCount >= 2) {
    flags.push("multi-stage-link-delivery");
  }

  return unique(flags);
}

async function analyzeSingleChain(artifact: UrlArtifact): Promise<LinkChain> {
  const wrapperProvider = extractWrapperProvider(artifact.url);
  const embeddedTarget = extractEmbeddedTarget(artifact.url);
  const trackingIndicators = extractTrackingIndicators(artifact.raw);
  const primaryTarget = embeddedTarget ?? artifact.url;

  const primary = await resolveHttpRedirects(primaryTarget);
  const clientRedirect = primary.html
    ? detectClientSideRedirect(primary.lastUrl, primary.html)
    : { detected: false, target: undefined, method: undefined };

  let finalTarget = primary.httpRedirectChain[primary.httpRedirectChain.length - 1] ?? embeddedTarget ?? artifact.url;
  const notes = [...primary.notes];

  if (clientRedirect.target) {
    const clientResolved = await resolveHttpRedirects(clientRedirect.target);
    notes.push(...clientResolved.notes);
    finalTarget = clientResolved.httpRedirectChain[clientResolved.httpRedirectChain.length - 1] ?? clientRedirect.target;
  }

  const riskFlags = buildRiskFlags({
    wrapperProvider,
    embeddedTarget,
    httpRedirectChain: primary.httpRedirectChain,
    clientSideRedirectTarget: clientRedirect.target,
    trackingIndicators,
    finalTarget,
    normalizedOriginal: artifact.url,
  });

  return {
    original: artifact.raw,
    normalizedOriginal: artifact.url,
    wrapperProvider,
    embeddedTarget,
    httpRedirectChain: primary.httpRedirectChain,
    clientSideRedirectDetected: clientRedirect.detected,
    clientSideRedirectTarget: clientRedirect.target,
    clientSideRedirectMethod: clientRedirect.method,
    finalTarget,
    trackingIndicators,
    riskFlags,
    notes: unique(notes.filter(Boolean)),
  };
}

export async function analyzeLinkChains(artifacts: UrlArtifact[]) {
  const urlArtifacts = artifacts.filter((item) => item.source === "body-text" || item.source === "body-html");
  const uniqueArtifacts = urlArtifacts.filter(
    (item, index, values) => values.findIndex((candidate) => candidate.url === item.url) === index,
  );

  return Promise.all(uniqueArtifacts.map(analyzeSingleChain));
}

export function getIntelUrlsFromChains(chains: LinkChain[]) {
  return unique(
    chains.flatMap((chain) => {
      const targets = [
        chain.finalTarget,
        chain.clientSideRedirectTarget,
        chain.embeddedTarget,
        chain.wrapperProvider ? undefined : chain.normalizedOriginal,
      ].filter((value): value is string => Boolean(value));
      return unique(targets.map(safeNormalizeUrl));
    }),
  );
}
