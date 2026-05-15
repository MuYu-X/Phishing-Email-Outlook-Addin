export type AiSummary = {
  intent: string;
  requestedAction: string;
  psychologicalTriggers: string;
  pretextingScenario: string;
  asksForSensitiveCredentials: string;
  involvesFinanceOrAccountSecurity: string;
<<<<<<< HEAD
  isMarketingOrSpam: string;
  riskLevel: string;
};

export type AiRecommendation = {
  classification: string;
  guidance: string;
  recommendedAction: string;
  rationale: string;
};

=======
  riskLevel: string;
};

>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
function extractJson(text: string) {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i)?.[1];
  if (fenced) return fenced.trim();

  const objectMatch = text.match(/\{[\s\S]*\}/);
  return objectMatch?.[0]?.trim() ?? text.trim();
}

export async function analyzeMailSemantics(
  input: {
    subject: string;
    bodyText: string;
    bodyHtml: string;
  },
  env: {
    apiKey?: string;
    apiUrl?: string;
    model?: string;
  },
): Promise<AiSummary | null> {
  const apiKey = env.apiKey?.trim();
  const apiUrl = env.apiUrl?.trim();
  const model = env.model?.trim();

  if (!apiKey || !apiUrl || !model) {
    return null;
  }

  const bodyText = input.bodyText.trim().slice(0, 12000);
  const bodyHtml = input.bodyHtml.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<script[\s\S]*?<\/script>/gi, "").slice(0, 12000);

  const prompt = [
    "You are a social engineering analyst and behavioral psychologist with strong expertise in psychological manipulation, pretexting, and abuse of human trust.",
    "",
    "Perform a deep behavioral assessment of the provided email content.",
    "Return strict JSON only. Do not include any extra explanation.",
<<<<<<< HEAD
    "Be careful not to over-classify routine notifications as phishing.",
    "System notifications, account activity alerts, reminders, shipping updates, receipts, newsletters, and informational notices are not phishing by default unless they push credential theft, unofficial payment, risky login/verification flow, or deceptive impersonation.",
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    "",
    "Required fields:",
    '1. intent: Email intent in concise English, such as "login", "password reset", "financial coordination", "executive impersonation", "urgent notice", or "unknown".',
    '2. requestedAction: The action requested by the email, summarized in one English sentence.',
    '3. psychologicalTriggers: Identify psychological manipulation tactics. Output either "yes: urgency / authority pressure / reciprocity / fear" style text or "no".',
    '4. pretextingScenario: Describe the false scenario or assumed identity the sender wants the recipient to believe, in one English sentence.',
    '5. asksForSensitiveCredentials: Whether the email requests sensitive credentials or pushes the recipient into an unofficial process. Output "yes: ..." or "no".',
    '6. involvesFinanceOrAccountSecurity: Whether the email involves money movement, payment approval, account access, or permission change. Output "yes: ..." or "no".',
<<<<<<< HEAD
    '7. isMarketingOrSpam: Whether the email is marketing, promotional content, newsletter-style outreach, unsolicited advertising, or general spam. Output "yes: ..." or "no".',
    '8. riskLevel: Risk level from a social engineering perspective. Use one of: low, medium, high, critical.',
=======
    '7. riskLevel: Risk level from a social engineering perspective. Use one of: low, medium, high, critical.',
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    "",
    "Data to analyze:",
    `Subject: ${input.subject || "(empty)"}`,
    `Body text: ${bodyText || "(empty)"}`,
    `Body HTML snippet: ${bodyHtml || "(empty)"}`,
  ].join("\n");

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "You are a social engineering analyst and behavioral psychologist. Return a strict JSON object only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    }),
  });

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`AI API error ${response.status} from ${apiUrl}: ${raw.slice(0, 500)}`);
  }

  const json = JSON.parse(raw) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };

  const content = json.choices?.[0]?.message?.content ?? "";
  const parsed = JSON.parse(extractJson(content)) as Partial<AiSummary>;

  return {
    intent: parsed.intent?.trim() || "unknown",
    requestedAction: parsed.requestedAction?.trim() || "not clearly stated",
    psychologicalTriggers: parsed.psychologicalTriggers?.trim() || "no",
    pretextingScenario: parsed.pretextingScenario?.trim() || "no obvious pretext identified",
    asksForSensitiveCredentials: parsed.asksForSensitiveCredentials?.trim() || "no",
    involvesFinanceOrAccountSecurity: parsed.involvesFinanceOrAccountSecurity?.trim() || "no",
<<<<<<< HEAD
    isMarketingOrSpam: parsed.isMarketingOrSpam?.trim() || "no",
    riskLevel: parsed.riskLevel?.trim() || "medium",
  };
}

export async function analyzeHandlingRecommendation(
  input: {
    analysisSummary: string;
  },
  env: {
    apiKey?: string;
    apiUrl?: string;
    model?: string;
  },
): Promise<AiRecommendation | null> {
  const apiKey = env.apiKey?.trim();
  const apiUrl = env.apiUrl?.trim();
  const model = env.model?.trim();

  if (!apiKey || !apiUrl || !model) {
    return null;
  }

  const summary = input.analysisSummary.trim().slice(0, 16000);

  const prompt = [
    "You are a SOC email triage analyst.",
    "",
    "Read the provided email analysis summary and produce a user-facing handling recommendation.",
    "Return strict JSON only. Do not include any extra explanation.",
    "",
    "Decision rules:",
    '1. If the email is phishing or likely malicious, recommend sending the email to SOC for investigation and containment.',
    '2. If the email is marketing, spam, or low-risk unsolicited mail, recommend blocking the sender or deleting the email. Mention that sending it to SOC is optional.',
    '3. If the email appears legitimate or normal, clearly say it appears normal. Mention that the user may still forward it to SOC for a second review if needed.',
    '4. Do not classify routine notifications, reminders, receipts, account activity notices, shipping updates, or other informational system emails as phishing unless the summary shows credential harvesting, unofficial payment/account workflow, impersonation pressure, or malicious technical findings.',
    '5. If the evidence is mixed but there is no credential request, no finance/account takeover action, and no malicious technical signal, prefer "legitimate" or "unknown" over "phishing".',
    "",
    "Required fields:",
    '1. classification: one of "phishing", "marketing_or_spam", "legitimate", or "unknown".',
    '2. guidance: a short English recommendation shown directly to the user.',
    '3. recommendedAction: one short English sentence describing the action to take.',
    '4. rationale: one short English sentence explaining the basis for the recommendation.',
    "",
    "Analysis summary:",
    summary || "(empty)",
  ].join("\n");

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "You are a SOC email triage analyst. Return a strict JSON object only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    }),
  });

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`AI API error ${response.status} from ${apiUrl}: ${raw.slice(0, 500)}`);
  }

  const json = JSON.parse(raw) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };

  const content = json.choices?.[0]?.message?.content ?? "";
  const parsed = JSON.parse(extractJson(content)) as Partial<AiRecommendation>;

  return {
    classification: parsed.classification?.trim() || "unknown",
    guidance: parsed.guidance?.trim() || "No AI handling recommendation available.",
    recommendedAction: parsed.recommendedAction?.trim() || "Review the analysis summary and decide whether to report to SOC.",
    rationale: parsed.rationale?.trim() || "The AI recommendation did not include a clear rationale.",
  };
}
=======
    riskLevel: parsed.riskLevel?.trim() || "medium",
  };
}
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
