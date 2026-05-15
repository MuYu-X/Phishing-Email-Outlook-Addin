import type { MailSnapshot, Ioc } from "../types";
import { analyzeHeaders } from "./headers";
import { enrichArchiveAttachments, type ArchiveProcessingResult } from "./archives";
import { analyzeContentSignals, type ContentSignals } from "./content-signals";
<<<<<<< HEAD
import { buildIndicators, extractUrlArtifactsAsync } from "./iocs";
import { analyzeLinkChains, getIntelUrlsFromChains, type LinkChain } from "./link-chains";
import { queryVirusTotal } from "../clients/virustotal";
import { queryThreatBook } from "../clients/threatbook";
import { resolveAnalysisTarget } from "./attached-email";
import { analyzeHandlingRecommendation, analyzeMailSemantics } from "../clients/ai";
=======
import { buildIndicators, extractUrlArtifactsAsync, extractUrlsAsync } from "./iocs";
import { queryVirusTotal } from "../clients/virustotal";
import { queryThreatBook } from "../clients/threatbook";
import { resolveAnalysisTarget } from "./attached-email";
import { analyzeMailSemantics } from "../clients/ai";
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

export type AnalysisReport = {
  headerAnalysis: ReturnType<typeof analyzeHeaders>;
  archiveResults: ArchiveProcessingResult[];
<<<<<<< HEAD
  linkChains: LinkChain[];
  contentSignals: ContentSignals;
  extracted: {
    urls: string[];
    intelUrls: string[];
=======
  contentSignals: ContentSignals;
  extracted: {
    urls: string[];
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    indicators: Ioc[];
  };
  recommendations: {
    esg: string[];
    fw: string[];
  };
  threatIntel: {
    virustotal: Awaited<ReturnType<typeof queryVirusTotal>>[];
    threatbook: Awaited<ReturnType<typeof queryThreatBook>>[];
  };
  aiSummary: Awaited<ReturnType<typeof analyzeMailSemantics>>;
<<<<<<< HEAD
  aiRecommendation: Awaited<ReturnType<typeof analyzeHandlingRecommendation>>;
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  summary: string;
};

function authSummary(values: string[]) {
  const text = values.join(" ").toLowerCase();
  const checks: Array<[RegExp, string]> = [
    [/\bsoftfail\b/, "softfail"],
    [/\bpermerror\b/, "permerror"],
    [/\btemperror\b/, "temperror"],
    [/\bfail\b/, "fail"],
    [/\bneutral\b/, "neutral"],
    [/\bnone\b/, "none"],
    [/\bpass\b/, "pass"],
  ];

  for (const [pattern, label] of checks) {
    if (pattern.test(text)) return label;
  }

  return "pass";
}

function formatVtStats(stats?: Record<string, number>) {
  if (!stats) return "no stats";
  const keys = ["malicious", "suspicious", "harmless", "undetected", "timeout", "confirmed-timeout"];
  const parts = keys
    .map((key) => (stats[key] !== undefined ? `${key} ${stats[key]}` : null))
    .filter((value): value is string => Boolean(value));
  return parts.length ? parts.join(", ") : "no stats";
}

function formatTbValue(item: { verdict: string; labels: string[]; responseCode?: number; verboseMsg?: string }) {
  if (item.verdict === "error") {
    const code = item.responseCode !== undefined ? `code=${item.responseCode}` : "";
    const msg = item.verboseMsg ? `msg=${item.verboseMsg}` : "";
    const meta = [code, msg].filter(Boolean).join(", ");
    return meta ? `error (${meta})` : "error";
  }

  return item.labels.length ? item.labels.join(", ") : item.verdict;
}

function defangUrl(value: string) {
  return value
    .replace(/^https:\/\//i, "hxxps://")
    .replace(/^http:\/\//i, "hxxp://");
}

function defangIfUrl(value: string) {
  return /^(https?:\/\/|www\.)/i.test(value) ? defangUrl(value) : value;
}

function isPublicIpv4(value: string) {
  const parts = value.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;

  const [a, b] = parts;
  if (a === 10) return false;
  if (a === 127) return false;
  if (a === 0) return false;
  if (a === 169 && b === 254) return false;
  if (a === 192 && b === 168) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a >= 224) return false;
  return true;
}

function extractUrlDomains(urls: string[]) {
  return [
    ...new Set(
      urls
        .map((value) => {
          try {
            return new URL(value).hostname.toLowerCase();
          } catch {
            return "";
          }
        })
        .filter(Boolean),
    ),
  ];
}

function isHighRisk(verdict: string) {
  return verdict === "malicious" || verdict === "suspicious";
}

function formatList(values: string[]) {
  return values.length ? values.join(", ") : "none";
}

<<<<<<< HEAD
function formatUrlChainLine(label: string, value: string) {
  return `    ${label}: ${value}`;
}

function startsWithYes(value?: string | null) {
  return value?.trim().toLowerCase().startsWith("yes") ?? false;
}

function detectMarketingHeuristics(input: {
  subject: string;
  bodyText: string;
  urls: string[];
}) {
  const text = `${input.subject}\n${input.bodyText}`;
  const matches: string[] = [];
  let score = 0;

  const rules: Array<{ reason: string; pattern: RegExp; weight: number }> = [
    { reason: "newsletter-keywords", pattern: /newsletter|mailing list|メールマガジン|メルマガ/i, weight: 3 },
    { reason: "subscription-management-language", pattern: /unsubscribe|opt[- ]?out|subscription preferences|登録・変更・解除|配信停止|解除はこちら/i, weight: 3 },
    { reason: "promotional-language", pattern: /promotion|promotional|campaign|coupon|discount|special offer|sale/i, weight: 2 },
    { reason: "informational-mailing-language", pattern: /送信元アドレス変更|配信以降変更|ご愛顧|今後とも|受信いただけるようになります/i, weight: 2 },
  ];

  for (const rule of rules) {
    if (!rule.pattern.test(text)) continue;
    matches.push(rule.reason);
    score += rule.weight;
  }

  if (input.urls.some((url) => /newsletter|mail-information/i.test(url))) {
    matches.push("newsletter-management-url");
    score += 3;
  }

  return {
    matched: score >= 4,
    reasons: [...new Set(matches)],
    score,
  };
}

function stabilizeRecommendation(input: {
  recommendation: Awaited<ReturnType<typeof analyzeHandlingRecommendation>>;
  aiSummary: Awaited<ReturnType<typeof analyzeMailSemantics>>;
  hasHighRiskIntel: boolean;
  hasSuspiciousContentSignals: boolean;
}) {
  const { recommendation, aiSummary, hasHighRiskIntel, hasSuspiciousContentSignals } = input;
  if (!recommendation || !aiSummary) {
    return recommendation;
  }

  const asksSensitive = startsWithYes(aiSummary.asksForSensitiveCredentials);
  const financeOrAccountSecurity = startsWithYes(aiSummary.involvesFinanceOrAccountSecurity);
  const marketingOrSpam = startsWithYes(aiSummary.isMarketingOrSpam);
  const hasTechnicalRisk = hasHighRiskIntel || hasSuspiciousContentSignals;

  if (recommendation.classification === "phishing" && marketingOrSpam && !asksSensitive && !financeOrAccountSecurity && !hasTechnicalRisk) {
    return {
      ...recommendation,
      classification: "marketing_or_spam",
      guidance: "This email looks more like marketing or spam than phishing. You can block the sender, delete it, or optionally forward it to SOC.",
      recommendedAction: "Block the sender or delete the message; SOC escalation is optional unless you still suspect abuse.",
      rationale: "The content appears promotional or unsolicited, without credential theft, payment pressure, or strong malicious technical indicators.",
    };
  }

  if (recommendation.classification === "phishing" && !asksSensitive && !financeOrAccountSecurity && !hasTechnicalRisk) {
    return {
      ...recommendation,
      classification: "unknown",
      guidance: "This email does not show clear phishing behavior from the current evidence. Review it as a normal or informational message unless you still have concerns.",
      recommendedAction: "Treat it as non-phishing for now, or forward it to SOC only if you want a second review.",
      rationale: "The analysis did not find credential harvesting, finance or account-takeover pressure, or strong malicious technical signals.",
    };
  }

  if (
    (recommendation.classification === "legitimate" || recommendation.classification === "unknown") &&
    marketingOrSpam &&
    !asksSensitive &&
    !financeOrAccountSecurity &&
    !hasTechnicalRisk
  ) {
    return {
      ...recommendation,
      classification: "marketing_or_spam",
      guidance: "This email appears to be a marketing, newsletter, or promotional notification rather than a normal business message.",
      recommendedAction: "Block the sender, delete the message, or optionally forward it to SOC if you want a second review.",
      rationale: "The message contains newsletter or subscription-management characteristics without phishing-style credential theft or malicious technical indicators.",
    };
  }

  return recommendation;
}

function extractHostname(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const COMMON_MAILBOX_PROVIDER_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "qq.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "163.com",
  "126.com",
  "sina.com",
  "sohu.com",
];

const COMMON_SHARED_PLATFORM_DOMAINS = [
  "facebook.com",
  "instagram.com",
  "whatsapp.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "google.com",
  "youtube.com",
  "github.com",
  "github.io",
  "microsoft.com",
  "apple.com",
  "secure-web.cisco.com",
];

function isCommonMailboxProviderDomain(domain: string) {
  const normalized = domain.trim().toLowerCase();
  return COMMON_MAILBOX_PROVIDER_DOMAINS.some(
    (value) => normalized === value || normalized.endsWith(`.${value}`),
  );
}

function isCommonSharedPlatformDomain(domain: string) {
  const normalized = domain.trim().toLowerCase();
  return COMMON_SHARED_PLATFORM_DOMAINS.some(
    (value) => normalized === value || normalized.endsWith(`.${value}`),
  );
}

=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
export async function runAnalysis(
  snapshot: MailSnapshot,
  env: {
    vtApiKey?: string;
    threatbookApiKey?: string;
    aiApiKey?: string;
    aiApiUrl?: string;
    aiModel?: string;
  },
): Promise<AnalysisReport> {
  const initialArchivePass = await enrichArchiveAttachments(snapshot);
  const snapshotAfterInitialArchive = initialArchivePass.snapshot;
  const resolvedSnapshot = await resolveAnalysisTarget(snapshotAfterInitialArchive);

  let archiveResults = [...initialArchivePass.archiveResults];
  snapshot = resolvedSnapshot;

  // Only run a second archive pass when the analysis target actually changed,
  // e.g. we switched into an attached .eml that may itself contain archives.
  if (resolvedSnapshot !== snapshotAfterInitialArchive) {
    const resolvedArchivePass = await enrichArchiveAttachments(resolvedSnapshot);
    snapshot = resolvedArchivePass.snapshot;
    archiveResults = [...archiveResults, ...resolvedArchivePass.archiveResults];
  }

  const headerAnalysis = analyzeHeaders(snapshot.rawHeaders);
  const urlArtifacts = await extractUrlArtifactsAsync(snapshot);
<<<<<<< HEAD
  const urls = [...new Set(urlArtifacts.map((item) => item.url))];
  const linkChains = await analyzeLinkChains(urlArtifacts);
  const bodyChainOriginalUrls = new Set(linkChains.map((item) => item.normalizedOriginal));
  const nonChainUrls = urls.filter((url) => !bodyChainOriginalUrls.has(url));
  const intelUrls = [...new Set([...nonChainUrls, ...getIntelUrlsFromChains(linkChains)])];
  const urlDomains = extractUrlDomains(intelUrls);
  const urlHostDomainsForIntel = urlDomains.filter((domain) => !isCommonSharedPlatformDomain(domain));
=======
  const urls = await extractUrlsAsync(snapshot);
  const urlDomains = extractUrlDomains(urls);
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  const bodyQrUrls = urlArtifacts.filter((item) => item.source === "body-qr").map((item) => item.url);
  const bodyQrDisplayUrls = urlArtifacts.filter((item) => item.source === "body-qr").map((item) => item.raw);
  const attachmentArtifactLines = urlArtifacts
    .filter((item) => item.source === "attachment-text" || item.source === "attachment-html" || item.source === "attachment-qr")
    .map((item) => `  - ${item.container ?? "attachment"} [${item.source}]: ${defangUrl(item.raw)}`);
  const attachmentHashes = snapshot.attachments.flatMap((item) => (item.sha256 ? [item.sha256] : []));
  const threatbookEnabled = Boolean(env.threatbookApiKey?.trim());
<<<<<<< HEAD
  const headerFromDomainsForIntel = headerAnalysis.headerFromDomains.filter((domain) => !isCommonMailboxProviderDomain(domain));
  const mailFromDomainsForIntel = headerAnalysis.mailFromDomains.filter((domain) => !isCommonMailboxProviderDomain(domain));
  const indicators = buildIndicators({
    urls: intelUrls,
    urlHostDomains: urlHostDomainsForIntel,
    routerIps: headerAnalysis.routerIps,
    routerDomains: headerAnalysis.firstHopRdns ? [headerAnalysis.firstHopRdns] : [],
    headerFromDomains: headerFromDomainsForIntel,
    mailFromDomains: mailFromDomainsForIntel,
=======
  const indicators = buildIndicators({
    urls,
    routerIps: headerAnalysis.routerIps,
    routerDomains: headerAnalysis.firstHopRdns ? [headerAnalysis.firstHopRdns] : [],
    headerFromDomains: headerAnalysis.headerFromDomains,
    mailFromDomains: headerAnalysis.mailFromDomains,
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    attachmentHashes,
  });
  const contentSignals = analyzeContentSignals({
    snapshot,
    headerFromDomains: headerAnalysis.headerFromDomains,
    mailFromDomains: headerAnalysis.mailFromDomains,
    firstHopRdns: headerAnalysis.firstHopRdns,
<<<<<<< HEAD
    urls: intelUrls,
  });

  const virustotal = await Promise.all(indicators.map((ioc) => queryVirusTotal(ioc, env.vtApiKey)));
  const threatbookIndicators = indicators.filter((ioc) => {
    if (ioc.kind !== "url") return true;
    const hostname = extractHostname(ioc.value);
    return hostname ? !isCommonSharedPlatformDomain(hostname) : true;
  });
  const threatbook = threatbookEnabled
    ? await Promise.all(
        threatbookIndicators.map((ioc) =>
=======
    urls,
  });

  const virustotal = await Promise.all(indicators.map((ioc) => queryVirusTotal(ioc, env.vtApiKey)));
  const threatbook = threatbookEnabled
    ? await Promise.all(
        indicators.map((ioc) =>
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
          queryThreatBook(ioc, {
            apiKey: env.threatbookApiKey,
          }),
        ),
      )
    : [];
  const aiSummary = await analyzeMailSemantics(
    {
      subject: snapshot.subject,
      bodyText: snapshot.bodyText,
      bodyHtml: snapshot.bodyHtml,
    },
    {
      apiKey: env.aiApiKey,
      apiUrl: env.aiApiUrl,
      model: env.aiModel,
    },
  );
<<<<<<< HEAD
  const marketingHeuristics = detectMarketingHeuristics({
    subject: snapshot.subject,
    bodyText: snapshot.bodyText,
    urls,
  });
  const normalizedAiSummary = aiSummary
    ? {
        ...aiSummary,
        isMarketingOrSpam:
          startsWithYes(aiSummary.isMarketingOrSpam) || !marketingHeuristics.matched
            ? aiSummary.isMarketingOrSpam
            : `yes: ${marketingHeuristics.reasons.join(", ")}`,
      }
    : aiSummary;
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

  const routeIp = headerAnalysis.routerIps[0] ?? "none";
  const routeRdns = headerAnalysis.firstHopRdns ?? "none";
  const senderDomains = [...new Set([...headerAnalysis.headerFromDomains, ...headerAnalysis.mailFromDomains])];
<<<<<<< HEAD
  const commonMailboxProviderSenderDomains = senderDomains.filter(isCommonMailboxProviderDomain);
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  const headerDomainsForLookup = [...new Set(routeRdns !== "none" ? [...senderDomains, routeRdns] : senderDomains)];

  const vtByKey = new Map(virustotal.map((item) => [`${item.indicator.kind}:${item.indicator.value}`, item]));
  const tbByKey = new Map(threatbook.map((item) => [`${item.indicator.kind}:${item.indicator.value}`, item]));

  const vtIp = vtByKey.get(`ip:${routeIp}`);
  const tbIp = threatbookEnabled ? tbByKey.get(`ip:${routeIp}`) : undefined;
  const vtHighRisk = virustotal.filter((item) => isHighRisk(item.verdict));
  const tbHighRisk = threatbook.filter((item) => isHighRisk(item.verdict));

  const riskyHeaderDomains = headerDomainsForLookup.filter((domain) => {
    const vt = vtByKey.get(`domain:${domain}`);
    const tb = tbByKey.get(`domain:${domain}`);
    return Boolean((vt && isHighRisk(vt.verdict)) || (tb && isHighRisk(tb.verdict)));
  });
<<<<<<< HEAD
  const riskySenderDomainsForRecommendation = riskyHeaderDomains.filter(
    (domain) => domain !== routeRdns && !isCommonMailboxProviderDomain(domain),
  );

  const riskyUrls = intelUrls.filter((url) => {
=======

  const riskyUrls = urls.filter((url) => {
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    const vt = vtByKey.get(`url:${url}`);
    const tb = tbByKey.get(`url:${url}`);
    return Boolean((vt && isHighRisk(vt.verdict)) || (tb && isHighRisk(tb.verdict)));
  });

  const riskyUrlDomains = urlDomains.filter((domain) => {
    const vt = vtByKey.get(`domain:${domain}`);
    const tb = tbByKey.get(`domain:${domain}`);
    return Boolean((vt && isHighRisk(vt.verdict)) || (tb && isHighRisk(tb.verdict)));
  });

  const recommendations = {
    esg: [
      ...(routeIp !== "none" && isPublicIpv4(routeIp) && ((vtIp && isHighRisk(vtIp.verdict)) || (tbIp && isHighRisk(tbIp.verdict)))
        ? [`Block IP: ${routeIp}`]
        : []),
      ...(routeRdns !== "none" && riskyHeaderDomains.includes(routeRdns)
        ? [`Block RDNS: ${routeRdns}`]
        : []),
<<<<<<< HEAD
      ...(riskySenderDomainsForRecommendation.length
        ? [`Block sender domain(s): ${riskySenderDomainsForRecommendation.join(", ")}`]
=======
      ...(riskyHeaderDomains.filter((domain) => domain !== routeRdns).length
        ? [`Block sender domain(s): ${riskyHeaderDomains.filter((domain) => domain !== routeRdns).join(", ")}`]
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
        : []),
    ],
    fw: [
      ...(riskyUrlDomains.length ? [`Block domain(s): ${riskyUrlDomains.join(", ")}`] : []),
      ...(riskyUrls.length ? [`Block URL(s): ${riskyUrls.join(", ")}`] : []),
    ],
  };

  if (!recommendations.esg.length) recommendations.esg = ["No clear ESG block recommendation"];
  if (!recommendations.fw.length) recommendations.fw = ["No clear FW block recommendation"];

<<<<<<< HEAD
  const displayUrlArtifacts = [
    ...new Map(
      urlArtifacts
        .filter((item) => item.source === "body-text" || item.source === "body-html")
        .map((item) => [item.url, item] as const),
    ).values(),
  ];
  const linkChainByOriginal = new Map(linkChains.map((item) => [item.normalizedOriginal, item]));
  const urlLines = displayUrlArtifacts.length
    ? displayUrlArtifacts.flatMap((item, index) => {
        const chain = linkChainByOriginal.get(item.url);
        const lines = [`  - ${defangUrl(item.raw)}`];

        if (chain?.httpRedirectChain.length) {
          lines.push(formatUrlChainLine("HTTP Redirects", chain.httpRedirectChain.map(defangUrl).join(" -> ")));
        }
        if (chain?.trackingIndicators.length) {
          lines.push(formatUrlChainLine("Tracking Indicators", formatList(chain.trackingIndicators)));
        }
        if (index < displayUrlArtifacts.length - 1) {
          lines.push("");
        }
        return lines;
      })
    : ["  - none"];
=======
  const displayUrls = [...new Set(urlArtifacts.filter((item) => item.source === "body-text" || item.source === "body-html").map((item) => item.raw))];
  const urlLines = displayUrls.length ? displayUrls.map((url) => `  - ${defangUrl(url)}`) : ["  - none"];
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  const bodyQrLines = bodyQrDisplayUrls.length ? bodyQrDisplayUrls.map((url) => `  - ${defangUrl(url)}`) : ["  - none"];
  const attachmentLines = snapshot.attachments.length
    ? snapshot.attachments.map((attachment) => {
        const archiveMeta = attachment.extractedFromArchive ? ` [from ${attachment.extractedFromArchive}]` : "";
        return `  - ${attachment.name}${archiveMeta}: ${attachment.sha256 ?? "no-hash"}`;
      })
    : ["  - none"];
  const attachmentUrlLines = attachmentArtifactLines.length ? attachmentArtifactLines : ["  - none"];
  const archiveLines = archiveResults.length
    ? archiveResults.map((item) => {
        const names = item.extractedNames.length ? `, entries=${item.extractedNames.join("; ")}` : "";
        const note = item.note ? `, note=${item.note}` : "";
        return `  - ${item.attachmentName}: ${item.status}, encrypted=${item.encrypted}, extracted=${item.extractedCount}${names}${note}`;
      })
    : ["  - none"];

  const vtFindingLines = vtHighRisk.length
    ? vtHighRisk.map((item) => {
        const stats = formatVtStats(item.stats);
        return `  - ${item.indicator.kind.toUpperCase()} ${defangIfUrl(item.indicator.value)}: ${item.verdict}${stats ? ` (${stats})` : ""}`;
      })
    : ["  - none"];

  const tbFindingLines = !threatbookEnabled
    ? ["  - disabled"]
    : tbHighRisk.length
      ? tbHighRisk.map((item) => {
          const labels = item.labels.length ? item.labels.join(", ") : item.verdict;
          return `  - ${item.indicator.kind.toUpperCase()} ${defangIfUrl(item.indicator.value)}: ${item.verdict}${labels ? ` (${labels})` : ""}`;
        })
      : ["  - none"];

  const homographLines = contentSignals.homograph.findings.length
    ? contentSignals.homograph.findings.map(
        (item) => `  - ${item.source} ${item.value}: ${item.reasons.join(", ")}`,
      )
    : ["  - none"];

  const htmlSmugglingLines = contentSignals.htmlSmuggling.findings.length
    ? contentSignals.htmlSmuggling.findings.map(
        (item) => `  - ${item.reason}${item.evidence ? ` (${item.evidence})` : ""}`,
      )
    : ["  - none"];

  const hiddenContentLines = [
    `  - zero-width-count: ${contentSignals.hiddenContent.zeroWidthCount}`,
    ...(contentSignals.hiddenContent.zeroWidthExamples.length
      ? contentSignals.hiddenContent.zeroWidthExamples.map((item) => `  - zero-width-example: ${item}`)
      : []),
    ...(contentSignals.hiddenContent.hiddenStyleFindings.length
      ? contentSignals.hiddenContent.hiddenStyleFindings.map(
          (item) => `  - ${item.reason}${item.evidence ? ` (${item.evidence})` : ""}`,
        )
      : contentSignals.hiddenContent.zeroWidthCount === 0
        ? ["  - no hidden-style findings"]
        : []),
  ];

<<<<<<< HEAD
  const baseSummary = [
    `Email Summary:`,
    `  - Intent: ${normalizedAiSummary?.intent ?? "disabled"}`,
    `  - Requested Action: ${normalizedAiSummary?.requestedAction ?? "disabled"}`,
    `  - Psychological Triggers: ${normalizedAiSummary?.psychologicalTriggers ?? "disabled"}`,
    `  - Pretexting Scenario: ${normalizedAiSummary?.pretextingScenario ?? "disabled"}`,
    `  - Asks for Sensitive Credentials: ${normalizedAiSummary?.asksForSensitiveCredentials ?? "disabled"}`,
    `  - Finance or Account Security Context: ${normalizedAiSummary?.involvesFinanceOrAccountSecurity ?? "disabled"}`,
    `  - Marketing or Spam: ${normalizedAiSummary?.isMarketingOrSpam ?? "disabled"}`,
    `  - Risk Level: ${normalizedAiSummary?.riskLevel ?? "disabled"}`,
=======
  const summary = [
    `AI Summary:`,
    `  - Intent: ${aiSummary?.intent ?? "disabled"}`,
    `  - Requested Action: ${aiSummary?.requestedAction ?? "disabled"}`,
    `  - Psychological Triggers: ${aiSummary?.psychologicalTriggers ?? "disabled"}`,
    `  - Pretexting Scenario: ${aiSummary?.pretextingScenario ?? "disabled"}`,
    `  - Asks for Sensitive Credentials: ${aiSummary?.asksForSensitiveCredentials ?? "disabled"}`,
    `  - Finance or Account Security Context: ${aiSummary?.involvesFinanceOrAccountSecurity ?? "disabled"}`,
    `  - Risk Level: ${aiSummary?.riskLevel ?? "disabled"}`,
    `Analysis Source: ${snapshot.source === "attached-email" ? `attached email (${snapshot.reportedAttachmentName ?? "unknown"})` : "current item"}`,
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    `SPF: ${authSummary(headerAnalysis.spf)}`,
    `DKIM: ${authSummary(headerAnalysis.dkim)}`,
    `DMARC: ${authSummary(headerAnalysis.dmarc)}`,
    `Return-Path vs Mail From: ${formatList(headerAnalysis.returnPathAddresses)} | ${formatList(headerAnalysis.mailFromAddresses)}`,
    `Header From vs Reply-To: ${formatList(headerAnalysis.headerFromAddresses)} | ${headerAnalysis.replyToAddresses.length ? formatList(headerAnalysis.replyToAddresses) : "reply-to not present"}`,
    `Sender Local-Part Analysis: ${headerAnalysis.senderLocalPartAnalysis.note}`,
<<<<<<< HEAD
    `Common Mailbox Provider Sender Domain(s): ${formatList(commonMailboxProviderSenderDomains)}`,
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    `0-hop IP: ${routeIp}`,
    `0-hop RDNS: ${routeRdns}`,
    `URLs: ${urls.length}`,
    ...urlLines,
    `Body QR URLs:`,
    ...bodyQrLines,
    `Attachments: ${snapshot.attachments.length}`,
    ...attachmentLines,
    `Archive Processing:`,
    ...archiveLines,
    `Attachment URLs / QR URLs:`,
    ...attachmentUrlLines,
    `Homograph Findings:`,
    ...homographLines,
    `HTML Smuggling Findings:`,
    ...htmlSmugglingLines,
    `Hidden Content Findings:`,
    ...hiddenContentLines,
    `VT Findings:`,
    ...vtFindingLines,
    `TB Findings:`,
    ...tbFindingLines,
    `VT(IP): ${vtIp ? formatVtStats(vtIp.stats) : "not found"}`,
    `TB(IP): ${!threatbookEnabled ? "disabled" : tbIp ? formatTbValue(tbIp) : "not found"}`,
    `Handling Recommendations:`,
    `ESG:`,
    ...recommendations.esg.map((item) => `  - ${item}`),
    `FW:`,
    ...recommendations.fw.map((item) => `  - ${item}`),
  ].join("\n");

<<<<<<< HEAD
  const aiRecommendation = await analyzeHandlingRecommendation(
    {
      analysisSummary: baseSummary,
    },
    {
      apiKey: env.aiApiKey,
      apiUrl: env.aiApiUrl,
      model: env.aiModel,
    },
  );
  const hasHighRiskIntel = vtHighRisk.length > 0 || tbHighRisk.length > 0;
  const hasSuspiciousContentSignals =
    contentSignals.homograph.findings.length > 0 ||
    contentSignals.htmlSmuggling.findings.length > 0 ||
    contentSignals.hiddenContent.zeroWidthCount > 0 ||
    contentSignals.hiddenContent.hiddenStyleFindings.length > 0;
  const stabilizedRecommendation = stabilizeRecommendation({
    recommendation: aiRecommendation,
    aiSummary: normalizedAiSummary,
    hasHighRiskIntel,
    hasSuspiciousContentSignals,
  });

  const summary = [
    `Recommendation:`,
    `  - Classification: ${stabilizedRecommendation?.classification ?? "disabled"}`,
    `  - Guidance: ${stabilizedRecommendation?.guidance ?? "disabled"}`,
    `  - Recommended Action: ${stabilizedRecommendation?.recommendedAction ?? "disabled"}`,
    `  - Rationale: ${stabilizedRecommendation?.rationale ?? "disabled"}`,
    ``,
    baseSummary,
  ].join("\n");

  return {
    headerAnalysis,
    archiveResults,
    linkChains,
    contentSignals,
    extracted: { urls, intelUrls, indicators },
    recommendations,
    threatIntel: { virustotal, threatbook },
    aiSummary: normalizedAiSummary,
    aiRecommendation: stabilizedRecommendation,
=======
  return {
    headerAnalysis,
    archiveResults,
    contentSignals,
    extracted: { urls, indicators },
    recommendations,
    threatIntel: { virustotal, threatbook },
    aiSummary,
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    summary,
  };
}
