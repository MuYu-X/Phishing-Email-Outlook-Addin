import type { MailSnapshot, Ioc } from "../types";
import { analyzeHeaders } from "./headers";
import { enrichArchiveAttachments, type ArchiveProcessingResult } from "./archives";
import { analyzeContentSignals, type ContentSignals } from "./content-signals";
import { buildIndicators, extractUrlArtifactsAsync, extractUrlsAsync } from "./iocs";
import { queryVirusTotal } from "../clients/virustotal";
import { queryThreatBook } from "../clients/threatbook";
import { resolveAnalysisTarget } from "./attached-email";
import { analyzeMailSemantics } from "../clients/ai";

export type AnalysisReport = {
  headerAnalysis: ReturnType<typeof analyzeHeaders>;
  archiveResults: ArchiveProcessingResult[];
  contentSignals: ContentSignals;
  extracted: {
    urls: string[];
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
  const urls = await extractUrlsAsync(snapshot);
  const urlDomains = extractUrlDomains(urls);
  const bodyQrUrls = urlArtifacts.filter((item) => item.source === "body-qr").map((item) => item.url);
  const bodyQrDisplayUrls = urlArtifacts.filter((item) => item.source === "body-qr").map((item) => item.raw);
  const attachmentArtifactLines = urlArtifacts
    .filter((item) => item.source === "attachment-text" || item.source === "attachment-html" || item.source === "attachment-qr")
    .map((item) => `  - ${item.container ?? "attachment"} [${item.source}]: ${defangUrl(item.raw)}`);
  const attachmentHashes = snapshot.attachments.flatMap((item) => (item.sha256 ? [item.sha256] : []));
  const threatbookEnabled = Boolean(env.threatbookApiKey?.trim());
  const indicators = buildIndicators({
    urls,
    routerIps: headerAnalysis.routerIps,
    routerDomains: headerAnalysis.firstHopRdns ? [headerAnalysis.firstHopRdns] : [],
    headerFromDomains: headerAnalysis.headerFromDomains,
    mailFromDomains: headerAnalysis.mailFromDomains,
    attachmentHashes,
  });
  const contentSignals = analyzeContentSignals({
    snapshot,
    headerFromDomains: headerAnalysis.headerFromDomains,
    mailFromDomains: headerAnalysis.mailFromDomains,
    firstHopRdns: headerAnalysis.firstHopRdns,
    urls,
  });

  const virustotal = await Promise.all(indicators.map((ioc) => queryVirusTotal(ioc, env.vtApiKey)));
  const threatbook = threatbookEnabled
    ? await Promise.all(
        indicators.map((ioc) =>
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

  const routeIp = headerAnalysis.routerIps[0] ?? "none";
  const routeRdns = headerAnalysis.firstHopRdns ?? "none";
  const senderDomains = [...new Set([...headerAnalysis.headerFromDomains, ...headerAnalysis.mailFromDomains])];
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

  const riskyUrls = urls.filter((url) => {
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
      ...(riskyHeaderDomains.filter((domain) => domain !== routeRdns).length
        ? [`Block sender domain(s): ${riskyHeaderDomains.filter((domain) => domain !== routeRdns).join(", ")}`]
        : []),
    ],
    fw: [
      ...(riskyUrlDomains.length ? [`Block domain(s): ${riskyUrlDomains.join(", ")}`] : []),
      ...(riskyUrls.length ? [`Block URL(s): ${riskyUrls.join(", ")}`] : []),
    ],
  };

  if (!recommendations.esg.length) recommendations.esg = ["No clear ESG block recommendation"];
  if (!recommendations.fw.length) recommendations.fw = ["No clear FW block recommendation"];

  const displayUrls = [...new Set(urlArtifacts.filter((item) => item.source === "body-text" || item.source === "body-html").map((item) => item.raw))];
  const urlLines = displayUrls.length ? displayUrls.map((url) => `  - ${defangUrl(url)}`) : ["  - none"];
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
    `SPF: ${authSummary(headerAnalysis.spf)}`,
    `DKIM: ${authSummary(headerAnalysis.dkim)}`,
    `DMARC: ${authSummary(headerAnalysis.dmarc)}`,
    `Return-Path vs Mail From: ${formatList(headerAnalysis.returnPathAddresses)} | ${formatList(headerAnalysis.mailFromAddresses)}`,
    `Header From vs Reply-To: ${formatList(headerAnalysis.headerFromAddresses)} | ${headerAnalysis.replyToAddresses.length ? formatList(headerAnalysis.replyToAddresses) : "reply-to not present"}`,
    `Sender Local-Part Analysis: ${headerAnalysis.senderLocalPartAnalysis.note}`,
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

  return {
    headerAnalysis,
    archiveResults,
    contentSignals,
    extracted: { urls, indicators },
    recommendations,
    threatIntel: { virustotal, threatbook },
    aiSummary,
    summary,
  };
}
