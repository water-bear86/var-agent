import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the BreakMaker monitoring console", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>BreakMaker/);
  assert.match(html, /Route atlas/);
  assert.match(html, /No actionable break right now/);
  assert.match(html, /breakmaker-logo\.png/);
  assert.match(html, /WETH/);
  assert.match(html, /USDE/);
  assert.match(html, /NVDA/);
  assert.match(html, /AAPL/);
  assert.match(html, /Scanning eligible markets/);
  assert.match(html, /Independent data/);
  assert.match(html, /Robinhood token/);
  assert.match(html, /Execution/);
  assert.match(html, /Opportunity queue/);
  assert.match(html, /Closest to break/);
  assert.match(html, /Newly strengthened/);
  assert.match(html, /Route lost/);
  assert.match(html, /Stale reference/);
  assert.match(html, /New discovery/);
  assert.match(html, /Copy evidence/);
  assert.match(html, /Open live JSON/);
  assert.match(html, /GET \/api\/signal\/latest/);
  assert.match(html, /Connect to BreakMaker/);
  assert.match(html, /Start with the ranked scanner/);
  assert.match(html, /Evidence, not a promise/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/);
});

test("keeps source configuration out of rendered HTML", async () => {
  const response = await render();
  const html = await response.text();
  assert.doesNotMatch(html, /ROBINHOOD_RPC_URL/);
  assert.doesNotMatch(html, /VERCEL_OIDC_TOKEN/);
  assert.doesNotMatch(html, /Bearer\s+[A-Za-z0-9._-]+/);
});

test("publishes machine-readable agent connection contracts", async () => {
  const [openApiSource, manifestSource, llmsText] = await Promise.all([
    readFile(new URL("../public/openapi.json", import.meta.url), "utf8"),
    readFile(
      new URL("../public/.well-known/breakmaker.json", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../public/llms.txt", import.meta.url), "utf8"),
  ]);
  const openApi = JSON.parse(openApiSource);
  const manifest = JSON.parse(manifestSource);

  assert.equal(openApi.openapi, "3.1.0");
  assert.equal(
    openApi.paths["/api/opportunities"].get.operationId,
    "scanOpportunities",
  );
  assert.equal(
    openApi.paths["/api/signal/latest"].get.operationId,
    "getLatestEvidence",
  );
  assert.equal(manifest.capabilities.execution, false);
  assert.equal(manifest.decision_contract.select_when.classification, "actionable");
  assert.match(llmsText, /Respect the response's refreshAfterSeconds/);
  assert.match(llmsText, /does not custody funds or execute trades/);
});
