import express from "express";
import { randomUUID } from "node:crypto";

const app = express();
app.use(express.json());

app.post("/ingest", (req, res) => {
  const fileName = (req.body as Record<string, unknown> | undefined)?.fileName;
  if (typeof fileName !== "string" || !fileName) {
    res.status(422).json({ error: "fileName required" });
    return;
  }
  const submissionId = `SUB-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
  res.json({ submissionId });
});

app.get("/events", (req, res) => {
  const submissionId = req.query.submissionId;
  const stage = req.query.stage;
  if (typeof submissionId !== "string" || typeof stage !== "string") {
    res.status(422).json({ error: "submissionId and stage required" });
    return;
  }
  res.json({ found: true, submissionId, stage });
});

const port = Number(process.env.METADATA_API_PORT ?? 8010);
const host = (process.env.METADATA_API_HOST ?? "127.0.0.1").trim();
const server = app.listen(port, host, () => {
  console.log(`metadata-local-ingest-stub listening on http://${host}:${port}`);
});
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `[ERROR] Port ${port} is already in use on ${host}. ` +
        `Stop the other process or set METADATA_API_PORT to a free port.`,
    );
    process.exit(1);
  }
  console.error(`[ERROR] ${err.message}`);
  process.exit(1);
});
