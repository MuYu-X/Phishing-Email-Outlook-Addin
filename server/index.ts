import "dotenv/config";
import express from "express";
import cors from "cors";
import { runAnalysis } from "./analysis/pipeline";
import { persistAnalysisResult } from "./storage";
import type { MailSnapshot } from "./types";
<<<<<<< HEAD
import { loadPhishingSimulationRules } from "./phishing-simulation";
=======
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(cors({ origin: "https://localhost:3000" }));
app.use(express.json({ limit: "50mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

<<<<<<< HEAD
app.get("/api/config", async (_req, res) => {
  res.json({
    socMailAddress: process.env.SOC_MAIL_ADDRESS ?? "",
    phishingSimulationRules: await loadPhishingSimulationRules(),
=======
app.get("/api/config", (_req, res) => {
  res.json({
    socMailAddress: process.env.SOC_MAIL_ADDRESS ?? "",
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd
  });
});

app.post("/api/analyze", async (req, res) => {
  try {
    const snapshot = req.body?.snapshot as MailSnapshot | undefined;
    if (!snapshot) {
      return res.status(400).send("Missing snapshot");
    }

    const report = await runAnalysis(snapshot, {
      vtApiKey: process.env.VT_API_KEY,
      threatbookApiKey: process.env.THREATBOOK_API_KEY,
      aiApiKey: process.env.AI_API_KEY,
      aiApiUrl: process.env.AI_API_URL,
      aiModel: process.env.AI_MODEL,
    });

    const storage = await persistAnalysisResult({
      snapshot,
      report,
    });

    res.json({
      ...report,
      storage,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${port}`);
});
