import type { MailSnapshot } from "../types";

export async function getAppConfig(): Promise<{
  socMailAddress: string;
  phishingSimulationRules?: Array<{
    sender: string;
    subject: string;
  }>;
}> {
  const response = await fetch("/api/config");
  if (!response.ok) {
    throw new Error(await response.text());
  }

  return response.json();
}

export async function analyzeMail(snapshot: MailSnapshot) {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ snapshot }),
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return response.json();
}
