import net from "node:net";

export type SenderLocalPartAnalysis = {
  address: string | null;
  localPart: string | null;
  verdict: "base64-like" | "hash-like" | "random-like" | "normal" | "missing";
  note: string;
};

export type HeaderAnalysis = {
  authenticationResults: string[];
  spf: string[];
  dkim: string[];
  dmarc: string[];
  arc: string[];
  routerIps: string[];
  firstHopRdns: string | null;
  headerFromDomains: string[];
  mailFromDomains: string[];
  headerFromAddresses: string[];
  mailFromAddresses: string[];
  returnPathAddresses: string[];
  replyToAddresses: string[];
  senderLocalPartAnalysis: SenderLocalPartAnalysis;
};

function unfold(rawHeaders: string) {
  return rawHeaders.replace(/\r?\n[ \t]+/g, " ");
}

function parseHeaderMap(rawHeaders: string) {
  const map = new Map<string, string[]>();
  for (const line of unfold(rawHeaders).split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index <= 0) continue;
    const name = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    const current = map.get(name) ?? [];
    current.push(value);
    map.set(name, current);
  }
  return map;
}

function extractEmailAddresses(value: string): string[] {
  const matches = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return [...new Set(matches.map((item) => item.trim().toLowerCase()))];
}

function extractDomainFromAddress(value: string): string | null {
  const atIndex = value.lastIndexOf("@");
  if (atIndex < 0) return null;
  const domain = value.slice(atIndex + 1).replace(/[>\]\),;]+$/g, "").trim().toLowerCase();
  return domain || null;
}

function extractIpv4s(value: string): string[] {
  const candidates = value.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
  return [...new Set(candidates.filter((ip) => net.isIPv4(ip)))];
}

function normalizeHost(value: string | null | undefined) {
  if (!value) return null;
  const host = value.replace(/^[<[(\s]+|[>\])\s;,:]+$/g, "").trim().toLowerCase();
  if (!host || net.isIP(host) !== 0) return null;
  if (!/[a-z0-9-]+\.[a-z0-9-]+/i.test(host)) return null;
  return host;
}

function extractTokens(values: string[] | undefined, token: "spf" | "dkim" | "dmarc" | "arc") {
  return (values ?? [])
    .flatMap((entry) => {
      const matches = entry.match(new RegExp(`${token}=([a-z0-9_\\-]+)`, "gi")) ?? [];
      return matches.map((match) => match.split("=")[1] ?? match);
    })
    .filter(Boolean);
}

function uniqueDomains(addresses: string[]) {
  return [...new Set(addresses.map((value) => extractDomainFromAddress(value)).filter((value): value is string => Boolean(value)))];
}

function extractHeaderAddresses(values: string[] | undefined) {
  return [...new Set((values ?? []).flatMap(extractEmailAddresses))];
}

function extractMailFromAddresses(authValues: string[] | undefined, returnPathValues: string[] | undefined) {
  const fromAuth = (authValues ?? []).flatMap((value) => {
    const matches = value.match(/(?:smtp\.mailfrom|mailfrom|return-path)=([^;\s]+)/gi) ?? [];
    return matches
      .map((match) => match.split("=").slice(1).join("="))
      .map((raw) => raw.replace(/^<|>$/g, "").trim())
      .flatMap(extractEmailAddresses);
  });

  const fromReturnPath = extractHeaderAddresses(returnPathValues);
  return [...new Set([...fromAuth, ...fromReturnPath])];
}

function extractFirstRouterIp(values: string[] | undefined) {
  const ordered = values ?? [];
  for (const value of ordered) {
    const ips = extractIpv4s(value);
    if (ips.length) return ips[0];
  }
  return null;
}

function extractFirstHopRdns(values: string[] | undefined) {
  const ordered = values ?? [];
  for (const value of ordered) {
    const hasIp = extractIpv4s(value).length > 0;
    if (!hasIp) continue;

    const candidates = [
      value.match(/\(([^()\s]+)\s+\[[^\]]+\]\)/i)?.[1],
      value.match(/\bfrom\s+([^\s(]+)/i)?.[1],
      value.match(/^\s*([^\s(]+)\s+\(/i)?.[1],
      value.match(/\bhelo=([^\s;]+)/i)?.[1],
    ];

    for (const candidate of candidates) {
      const host = normalizeHost(candidate);
      if (host) return host;
    }
  }

  return null;
}

function analyzeSenderLocalPart(addresses: string[]): SenderLocalPartAnalysis {
  const address = addresses[0] ?? null;
  if (!address) {
    return {
      address: null,
      localPart: null,
      verdict: "missing",
      note: "No sender email address was extracted",
    };
  }

  const localPart = address.split("@")[0] ?? "";
  const compact = localPart.replace(/[._-]/g, "");
  const isHex = /^[a-f0-9]+$/i.test(compact) && [16, 24, 32, 40, 64].includes(compact.length);
  const isBase64Like =
    compact.length >= 12 &&
    /^[a-z0-9+/=]+$/i.test(compact) &&
    (compact.length % 4 === 0 || /[+/=]/.test(compact));
  const digitRatio = compact ? (compact.match(/\d/g)?.length ?? 0) / compact.length : 0;
  const vowelRatio = compact ? (compact.match(/[aeiou]/gi)?.length ?? 0) / compact.length : 0;
  const isRandomLike =
    compact.length >= 10 &&
    /^[a-z0-9]+$/i.test(compact) &&
    digitRatio >= 0.25 &&
    vowelRatio <= 0.2;

  if (isHex) {
    return {
      address,
      localPart,
      verdict: "hash-like",
      note: "The sender local part appears hash-like",
    };
  }

  if (isBase64Like) {
    return {
      address,
      localPart,
      verdict: "base64-like",
      note: "The sender local part appears Base64-like",
    };
  }

  if (isRandomLike) {
    return {
      address,
      localPart,
      verdict: "random-like",
      note: "The sender local part appears random-like",
    };
  }

  return {
    address,
    localPart,
    verdict: "normal",
    note: "No obvious Base64, hash-like, or random-string pattern was observed in the sender local part",
  };
}

export function analyzeHeaders(rawHeaders: string): HeaderAnalysis {
  const map = parseHeaderMap(rawHeaders);
  const received = map.get("received") ?? [];
  const auth = map.get("authentication-results") ?? [];
  const arcAuth = map.get("arc-authentication-results") ?? [];
  const receivedSpf = map.get("received-spf") ?? [];
  const from = map.get("from") ?? [];
  const replyTo = map.get("reply-to") ?? [];
  const returnPath = map.get("return-path") ?? [];

  const headerFromAddresses = extractHeaderAddresses(from);
  const replyToAddresses = extractHeaderAddresses(replyTo);
  const returnPathAddresses = extractHeaderAddresses(returnPath);
  const mailFromAddresses = extractMailFromAddresses(auth, returnPath);
  const firstHopIp = extractFirstRouterIp(received);

  return {
    authenticationResults: auth,
    spf: [...new Set([...extractTokens(auth, "spf"), ...receivedSpf])],
    dkim: [...new Set(extractTokens(auth, "dkim"))],
    dmarc: [...new Set(extractTokens(auth, "dmarc"))],
    arc: [
      ...new Set([
        ...extractTokens(arcAuth, "arc"),
        ...(map.get("arc-seal") ?? []),
        ...(map.get("arc-message-signature") ?? []),
      ]),
    ],
    routerIps: firstHopIp ? [firstHopIp] : [],
    firstHopRdns: extractFirstHopRdns(received),
    headerFromDomains: uniqueDomains(headerFromAddresses),
    mailFromDomains: uniqueDomains(mailFromAddresses),
    headerFromAddresses,
    mailFromAddresses,
    returnPathAddresses,
    replyToAddresses,
    senderLocalPartAnalysis: analyzeSenderLocalPart(headerFromAddresses),
  };
}
