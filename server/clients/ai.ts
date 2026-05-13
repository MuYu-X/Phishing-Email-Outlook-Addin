export type AiSummary = {
  intent: string;
  requestedAction: string;
  psychologicalTriggers: string;
  pretextingScenario: string;
  asksForSensitiveCredentials: string;
  involvesFinanceOrAccountSecurity: string;
  riskLevel: string;
};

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
    "",
    "Required fields:",
    '1. intent: Email intent in concise English, such as "login", "password reset", "financial coordination", "executive impersonation", "urgent notice", or "unknown".',
    '2. requestedAction: The action requested by the email, summarized in one English sentence.',
    '3. psychologicalTriggers: Identify psychological manipulation tactics. Output either "yes: urgency / authority pressure / reciprocity / fear" style text or "no".',
    '4. pretextingScenario: Describe the false scenario or assumed identity the sender wants the recipient to believe, in one English sentence.',
    '5. asksForSensitiveCredentials: Whether the email requests sensitive credentials or pushes the recipient into an unofficial process. Output "yes: ..." or "no".',
    '6. involvesFinanceOrAccountSecurity: Whether the email involves money movement, payment approval, account access, or permission change. Output "yes: ..." or "no".',
    '7. riskLevel: Risk level from a social engineering perspective. Use one of: low, medium, high, critical.',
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
    riskLevel: parsed.riskLevel?.trim() || "medium",
  };
}
