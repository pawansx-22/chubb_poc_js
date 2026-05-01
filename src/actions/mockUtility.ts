function apiBase(): string {
  return (process.env.METADATA_API_BASE ?? "http://127.0.0.1:8010").replace(/\/+$/, "");
}

function ingestUrl(): string {
  return `${apiBase()}/ingest`;
}

function eventsUrl(): string {
  return `${apiBase()}/events`;
}

function responseHasEvent(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  if (d.found === true) return true;
  const events = d.events;
  if (Array.isArray(events) && events.length > 0) return true;
  if (d.event !== undefined && d.event !== null) return true;
  return false;
}

async function fetchJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    let body: unknown = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }
    return { status: resp.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function defaultSendEmailApi(fileName: string): Promise<string> {
  console.log("[API] POST /ingest");
  console.log(`[API REQUEST] fileName=${fileName}`);
  let result: { status: number; body: unknown };
  try {
    result = await fetchJson(
      ingestUrl(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName }),
      },
      30000,
    );
  } catch (e: any) {
    throw new Error(`Ingest request failed: ${e?.message ?? e}`);
  }
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Ingest request failed: HTTP ${result.status}`);
  }
  const body = result.body as Record<string, unknown> | null;
  const submissionId = body?.submissionId;
  if (submissionId === undefined || submissionId === null) {
    throw new Error("Ingest response missing submissionId");
  }
  const submissionIdStr = String(submissionId).trim();
  if (!submissionIdStr) {
    throw new Error("Ingest response missing submissionId");
  }
  console.log(`[API RESPONSE] submissionId=${submissionIdStr}`);
  return submissionIdStr;
}

async function defaultWaitForEvent(
  submissionId: string,
  stage: string,
  timeoutSec = 15,
): Promise<boolean> {
  const deadline = Date.now() + timeoutSec * 1000;
  while (true) {
    if (Date.now() >= deadline) {
      console.log("[POLL TIMEOUT]");
      throw new Error(
        `Event poll timed out after ${timeoutSec}s (submissionId='${submissionId}', stage='${stage}')`,
      );
    }
    console.log(`[POLL] checking submissionId=${submissionId} stage=${stage}`);
    try {
      const url = `${eventsUrl()}?submissionId=${encodeURIComponent(submissionId)}&stage=${encodeURIComponent(stage)}`;
      const result = await fetchJson(url, { method: "GET" }, 30000);
      if (result.status === 200 && responseHasEvent(result.body)) {
        console.log("[POLL SUCCESS]");
        return true;
      }
    } catch {
      // swallow request errors and retry until timeout
    }

    if (Date.now() >= deadline) {
      console.log("[POLL TIMEOUT]");
      throw new Error(
        `Event poll timed out after ${timeoutSec}s (submissionId='${submissionId}', stage='${stage}')`,
      );
    }
    console.log("[POLL] retrying...");
    await sleep(1000);
  }
}

async function defaultValidateKafkaEvent(
  submissionId: string,
  stage: string,
  timeoutSec = 15,
): Promise<boolean> {
  console.log("[VALIDATE] checking Kafka event");
  await hooks.waitForEvent(submissionId, stage, timeoutSec);
  return true;
}

export const hooks = {
  sendEmailApi: defaultSendEmailApi as (fileName: string) => Promise<string>,
  waitForEvent: defaultWaitForEvent as (submissionId: string, stage: string, timeoutSec?: number) => Promise<boolean>,
  validateKafkaEvent: defaultValidateKafkaEvent as (submissionId: string, stage: string, timeoutSec?: number) => Promise<boolean>,
};

export function resetHooks(): void {
  hooks.sendEmailApi = defaultSendEmailApi;
  hooks.waitForEvent = defaultWaitForEvent;
  hooks.validateKafkaEvent = defaultValidateKafkaEvent;
}

export function sendEmailApi(fileName: string): Promise<string> {
  return hooks.sendEmailApi(fileName);
}

export function waitForEvent(
  submissionId: string,
  stage: string,
  timeoutSec?: number,
): Promise<boolean> {
  return hooks.waitForEvent(submissionId, stage, timeoutSec);
}

export function validateKafkaEvent(
  submissionId: string,
  stage: string,
  timeoutSec?: number,
): Promise<boolean> {
  return hooks.validateKafkaEvent(submissionId, stage, timeoutSec);
}
