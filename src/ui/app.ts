import { analyzeMail, getAppConfig } from "../lib/api";
import { collectCurrentMailSnapshot, reportCurrentMailToSoc } from "../lib/office";

function extractSummary(report: unknown) {
  if (report && typeof report === "object" && "summary" in report) {
    const summary = (report as { summary?: unknown }).summary;
    return typeof summary === "string" ? summary : undefined;
  }

  return undefined;
}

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
    </div>
  `;

  const status = root.querySelector<HTMLDivElement>("#status")!;
  const reportBtn = root.querySelector<HTMLButtonElement>("#reportBtn")!;

  const setStatus = (message: string, kind: "normal" | "ok" | "error" = "normal") => {
    status.textContent = message;
    status.className = `status ${kind === "normal" ? "" : kind}`.trim();
  };

  reportBtn.addEventListener("click", async () => {
    try {
      setStatus("Collecting mail snapshot...");
      reportBtn.disabled = true;

      const snapshot = await collectCurrentMailSnapshot();

      setStatus("Running analysis...");
      const report = await analyzeMail(snapshot);

      setStatus("Opening SOC report draft...");
      const config = await getAppConfig();
      await reportCurrentMailToSoc(config.socMailAddress, {
        summary: extractSummary(report),
        sender: snapshot.sender,
      });

      setStatus("SOC report draft opened.", "ok");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus(message, "error");
    } finally {
      reportBtn.disabled = false;
    }
  });
}
