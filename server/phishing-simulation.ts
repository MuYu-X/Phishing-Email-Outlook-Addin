import fs from "node:fs/promises";
import path from "node:path";

export type PhishingSimulationRule = {
  sender: string;
  subject: string;
};

function normalize(value: string) {
  return value.trim().toLowerCase();
}

export async function loadPhishingSimulationRules() {
  const filePath = path.resolve(process.cwd(), "config", "phishing-simulation-rules.json");

  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") {
        return [];
      }

      const sender = "sender" in item ? String((item as { sender?: unknown }).sender ?? "").trim() : "";
      const subject = "subject" in item ? String((item as { subject?: unknown }).subject ?? "").trim() : "";
      if (!sender || !subject) {
        return [];
      }

      return [{ sender, subject }];
    });
  } catch {
    return [];
  }
}

export function matchPhishingSimulationRule(
  input: {
    sender: string;
    subject: string;
  },
  rules: PhishingSimulationRule[],
) {
  const normalizedSender = normalize(input.sender);
  const normalizedSubject = normalize(input.subject);

  return rules.find((rule) => {
    const senderMatch = normalizedSender === normalize(rule.sender);
    const subjectMatch = normalizedSubject === normalize(rule.subject);
    return senderMatch && subjectMatch;
  }) ?? null;
}
