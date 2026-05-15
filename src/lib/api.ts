import type { MailSnapshot } from "../types";

<<<<<<< HEAD
export async function getAppConfig(): Promise<{
  socMailAddress: string;
  phishingSimulationRules?: Array<{
    sender: string;
    subject: string;
  }>;
}> {
=======
export async function getAppConfig(): Promise<{ socMailAddress: string }> {
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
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
