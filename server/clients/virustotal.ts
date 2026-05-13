import type { Ioc } from "../types";

type VtVerdict = "malicious" | "suspicious" | "harmless" | "undetected" | "timeout" | "skipped";

export type VtResult = {
  provider: "virustotal";
  indicator: Ioc;
  verdict: VtVerdict;
  stats?: Record<string, number>;
  reputation?: number;
  raw?: unknown;
};

function base64Url(input: string) {
  return Buffer.from(input, "utf8").toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function verdictFromStats(stats?: Record<string, number>): VtVerdict {
  if (!stats) return "undetected";
  if ((stats.malicious ?? 0) > 0) return "malicious";
  if ((stats.suspicious ?? 0) > 0) return "suspicious";
  if ((stats.harmless ?? 0) > 0) return "harmless";
  return "undetected";
}

function statsFromAnalysisResults(results: Record<string, { category?: string }>): Record<string, number> {
  const stats: Record<string, number> = {};
  for (const result of Object.values(results ?? {})) {
    const category = result?.category?.toLowerCase();
    if (!category) continue;
    stats[category] = (stats[category] ?? 0) + 1;
  }
  return stats;
}

async function parseResponse(response: Response) {
  const raw = await response.text();
  try {
    return { raw, json: raw ? JSON.parse(raw) : null };
  } catch {
    return { raw, json: null };
  }
}

export async function queryVirusTotal(indicator: Ioc, apiKey?: string): Promise<VtResult> {
  if (!apiKey) {
    return { provider: "virustotal", indicator, verdict: "skipped" };
  }

  const endpoint = (() => {
    switch (indicator.kind) {
      case "url":
        return `https://www.virustotal.com/api/v3/urls/${base64Url(indicator.value)}`;
      case "domain":
        return `https://www.virustotal.com/api/v3/domains/${encodeURIComponent(indicator.value)}`;
      case "ip":
        return `https://www.virustotal.com/api/v3/ip_addresses/${encodeURIComponent(indicator.value)}`;
      case "file":
        return `https://www.virustotal.com/api/v3/files/${encodeURIComponent(indicator.value)}`;
    }
  })();

  const response = await fetch(endpoint, {
    headers: {
      "x-apikey": apiKey,
    },
  });

  if (response.status === 404) {
    return {
      provider: "virustotal",
      indicator,
      verdict: "undetected",
    };
  }

  if (!response.ok) {
    return {
      provider: "virustotal",
      indicator,
      verdict: "timeout",
      raw: await response.text(),
    };
  }

  const json = await response.json();
  const stats =
    json?.data?.attributes?.last_analysis_stats ??
    statsFromAnalysisResults(json?.data?.attributes?.last_analysis_results ?? {});
  return {
    provider: "virustotal",
    indicator,
    verdict: verdictFromStats(stats),
    stats,
    reputation: json?.data?.attributes?.reputation,
    raw: json,
  };
}
