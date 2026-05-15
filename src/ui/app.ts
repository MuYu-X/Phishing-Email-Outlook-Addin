import { analyzeMail, getAppConfig } from "../lib/api";
import { collectCurrentMailSnapshot, reportCurrentMailToSoc } from "../lib/office";

function extractSummary(report: unknown) {
  if (report && typeof report === "object" && "summary" in report) {
    const summary = (report as { summary?: unknown }).summary;
    return typeof summary === "string" ? summary : undefined;
  }

  return undefined;
}

<<<<<<< HEAD
function extractClassification(report: unknown) {
  if (report && typeof report === "object" && "aiRecommendation" in report) {
    const recommendation = (report as { aiRecommendation?: unknown }).aiRecommendation;
    if (recommendation && typeof recommendation === "object" && "classification" in recommendation) {
      const classification = (recommendation as { classification?: unknown }).classification;
      return typeof classification === "string" ? classification.trim().toLowerCase() : "";
    }
  }

  return "";
}

function extractSenderDomain(sender: string) {
  const match = sender.match(/@([^>\s]+)$/);
  return match?.[1]?.trim().toLowerCase() ?? "";
}

async function copyToClipboard(value: string) {
  if (!value || !navigator.clipboard?.writeText) {
    return false;
  }

  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function matchesSimulationRule(
  snapshot: {
    sender: string;
    subject: string;
  },
  rules: Array<{ sender: string; subject: string }> = [],
) {
  const sender = normalize(snapshot.sender);
  const subject = normalize(snapshot.subject);

  return rules.find((rule) => normalize(rule.sender) === sender && normalize(rule.subject) === subject) ?? null;
}

=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
export function renderApp(root: HTMLElement) {
  root.innerHTML = `
    <div class="shell">
      <section class="hero">
        <h1 class="title">Phishing Email Analyzer</h1>
        <p class="subtitle">Report the current email to SOC. The add-in will analyze the message in the background, include the summary in the draft body, and attach the original email.</p>
        <div class="actions">
          <button class="btn" id="reportBtn">Report to SOC</button>
        </div>
        <div class="status" id="status">Ready.</div>
      </section>
<<<<<<< HEAD
      <div id="decisionModal" style="display:none;position:fixed;inset:0;background:rgba(15,23,42,.38);z-index:9999;align-items:center;justify-content:center;padding:16px;">
        <div style="width:min(100%,420px);background:#fff;border:1px solid #d8dee8;border-radius:12px;box-shadow:0 18px 40px rgba(15,23,42,.16);padding:18px;">
          <div id="decisionTitle" style="font:600 18px/1.35 'Segoe UI',Arial,sans-serif;color:#0f172a;margin:0 0 10px;"></div>
          <div id="decisionMessage" style="font:400 14px/1.5 'Segoe UI',Arial,sans-serif;color:#334155;white-space:pre-wrap;"></div>
          <div id="decisionActions" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;"></div>
        </div>
      </div>
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    </div>
  `;

  const status = root.querySelector<HTMLDivElement>("#status")!;
  const reportBtn = root.querySelector<HTMLButtonElement>("#reportBtn")!;
<<<<<<< HEAD
  const decisionModal = root.querySelector<HTMLDivElement>("#decisionModal")!;
  const decisionTitle = root.querySelector<HTMLDivElement>("#decisionTitle")!;
  const decisionMessage = root.querySelector<HTMLDivElement>("#decisionMessage")!;
  const decisionActions = root.querySelector<HTMLDivElement>("#decisionActions")!;
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

  const setStatus = (message: string, kind: "normal" | "ok" | "error" = "normal") => {
    status.textContent = message;
    status.className = `status ${kind === "normal" ? "" : kind}`.trim();
  };

<<<<<<< HEAD
  const submitToSoc = async (summary: string | undefined, sender: string) => {
    setStatus("Opening SOC report draft...");
    const config = await getAppConfig();
    await reportCurrentMailToSoc(config.socMailAddress, {
      summary,
      sender,
    });
    setStatus("SOC report draft opened.", "ok");
  };

  const openDecisionModal = (input: {
    title: string;
    message: string;
    options: Array<{ id: string; label: string }>;
  }) =>
    new Promise<string>((resolve) => {
      decisionTitle.textContent = input.title;
      decisionMessage.textContent = input.message;
      decisionActions.innerHTML = "";
      decisionModal.style.display = "flex";

      for (const option of input.options) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = option.label;
        button.className = "btn";
        button.style.flex = "1 1 auto";
        button.addEventListener("click", () => {
          decisionModal.style.display = "none";
          resolve(option.id);
        });
        decisionActions.appendChild(button);
      }
    });

=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  reportBtn.addEventListener("click", async () => {
    try {
      setStatus("Collecting mail snapshot...");
      reportBtn.disabled = true;

      const snapshot = await collectCurrentMailSnapshot();
<<<<<<< HEAD
      const config = await getAppConfig();
      const simulationMatch = matchesSimulationRule(snapshot, config.phishingSimulationRules ?? []);

      if (simulationMatch) {
        await openDecisionModal({
          title: "Phishing Simulation",
          message: [
            "This email matches a configured phishing simulation exercise.",
            "No SOC submission is required.",
          ].join("\n"),
          options: [{ id: "ok", label: "OK" }],
        });
        setStatus("Configured phishing simulation detected.", "ok");
        return;
      }

      setStatus("Running analysis...");
      const report = await analyzeMail(snapshot);
      const summary = extractSummary(report);
      const classification = extractClassification(report);
      const senderDomain = extractSenderDomain(snapshot.sender);

      if (classification === "phishing") {
        await submitToSoc(summary, snapshot.sender);
        return;
      }

      if (classification === "marketing_or_spam") {
        const choice = await openDecisionModal({
          title: "Marketing or Spam",
          message: [
            "This email appears to be marketing or spam.",
            "Choose whether to block the sender, block the sender domain, or continue submitting it to SOC.",
          ].join("\n"),
          options: [
            { id: "block-sender", label: "Block Sender" },
            { id: "block-domain", label: "Block Domain" },
            { id: "submit-soc", label: "Submit to SOC" },
            { id: "cancel", label: "Cancel" },
          ],
        });

        if (choice === "submit-soc") {
          await submitToSoc(summary, snapshot.sender);
          return;
        }

        if (choice === "block-sender") {
          const copied = await copyToClipboard(snapshot.sender);
          setStatus(
            copied
              ? `Sender copied: ${snapshot.sender}. Outlook add-ins cannot block senders directly. Use Outlook's block/junk settings.`
              : `Outlook add-ins cannot block senders directly. Block sender manually in Outlook: ${snapshot.sender}`,
            "ok",
          );
          return;
        }

        if (choice === "block-domain") {
          if (!senderDomain) {
            setStatus("Sender domain could not be determined.", "error");
            return;
          }

          const copied = await copyToClipboard(senderDomain);
          setStatus(
            copied
              ? `Sender domain copied: ${senderDomain}. Outlook add-ins cannot block domains directly. Use Outlook's block/junk settings.`
              : `Outlook add-ins cannot block domains directly. Block sender domain manually in Outlook: ${senderDomain}`,
            "ok",
          );
          return;
        }

        setStatus("Submission cancelled.");
        return;
      }

      const proceed = await openDecisionModal({
        title: "Normal Email",
        message: "This email appears legitimate. Do you want to continue submitting it to SOC for a second review?",
        options: [
          { id: "continue", label: "Continue" },
          { id: "cancel", label: "Cancel" },
        ],
      });

      if (proceed === "continue") {
        await submitToSoc(summary, snapshot.sender);
        return;
      }

      setStatus("Submission cancelled.");
=======

      setStatus("Running analysis...");
      const report = await analyzeMail(snapshot);

      setStatus("Opening SOC report draft...");
      const config = await getAppConfig();
      await reportCurrentMailToSoc(config.socMailAddress, {
        summary: extractSummary(report),
        sender: snapshot.sender,
      });

      setStatus("SOC report draft opened.", "ok");
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus(message, "error");
    } finally {
<<<<<<< HEAD
      decisionModal.style.display = "none";
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
      reportBtn.disabled = false;
    }
  });
}
