"use client";

import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileJson,
  Play,
  Radio,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_MARKET_ASSET,
  MARKET_ASSETS,
  USDG_TOKEN_ADDRESS,
  type MarketAsset,
} from "../../lib/assets";
import {
  evidenceRows,
  replayPoints,
  replaySignal,
} from "../../lib/replay";
import type {
  DiscoveryReport,
  FeedStatus,
  MarketSnapshot,
  OpportunityScan,
  RwaPoint,
} from "../../lib/types";
import { PremiumChart } from "./PremiumChart";
import { RouteAtlas } from "./RouteAtlas";

const chainPollIntervalMs = 15_000;
const marketPollIntervalMs = 15_000;
const scannerPollIntervalMs = 15_000;
const discoveryPollIntervalMs = 24 * 60 * 60 * 1_000;
const x402Enabled = process.env.NEXT_PUBLIC_X402_ENABLED === "true";
type CopyKind = "json" | "curl" | "agent";
const replayPacketJson = JSON.stringify(
  {
    signal_id: replaySignal.signal_id,
    chain_id: replaySignal.chain_id,
    asset: replaySignal.asset,
    trigger: replaySignal.trigger,
    token_price_usd: replaySignal.token_price_usd,
    fair_value_usd: replaySignal.fair_value_usd,
    premium_pct: replaySignal.premium_pct,
    oracle_age_seconds: replaySignal.oracle_age_seconds,
    ui_multiplier: replaySignal.ui_multiplier,
    confidence: replaySignal.confidence,
    observed_at: replaySignal.observed_at,
    evidence: {
      network: replaySignal.evidence.network,
      token_contract: shortAddress(replaySignal.token_address),
    },
  },
  null,
  2,
);

export function BreakMakerDashboard() {
  const shockIndex = replayPoints.findIndex(
    (point) => Math.abs(point.premiumPct) >= 2,
  );
  const [activeIndex, setActiveIndex] = useState(shockIndex);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<"live" | "replay">("live");
  const [selectedAsset, setSelectedAsset] =
    useState<MarketAsset>(DEFAULT_MARKET_ASSET);
  const [feed, setFeed] = useState<FeedStatus | null>(null);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [scan, setScan] = useState<OpportunityScan | null>(null);
  const [discovery, setDiscovery] = useState<DiscoveryReport | null>(null);
  const [edgeDeltas, setEdgeDeltas] = useState<
    Partial<Record<MarketAsset, number>>
  >({});
  const [connectMode, setConnectMode] = useState<"human" | "agent">("human");
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const selectedAssetRef = useRef<MarketAsset>(DEFAULT_MARKET_ASSET);
  const initialScanAppliedRef = useRef(false);
  const manualSelectionRef = useRef(false);
  const previousEdgesRef = useRef<Partial<Record<MarketAsset, number>>>({});
  const current = replayPoints[activeIndex];
  const selectedConfig = MARKET_ASSETS[selectedAsset];
  const selectedScanResult = scan?.results.find(
    (result) => result.asset === selectedAsset,
  );
  const selectedQuoteSizeTokens =
    selectedScanResult?.confirmationStatus === "confirmed"
      ? selectedScanResult.quoteSizeTokens
      : selectedConfig.quoteSizeTokens;
  const selectedFeedAsset = feed?.assets.find(
    (asset) => asset.symbol === selectedAsset,
  );
  const tokenUrl = tokenExplorerUrl(
    market?.tokenAddress ?? selectedFeedAsset?.address ?? selectedConfig.tokenAddress,
  );
  const liveApiPath = `/api/signal/latest?asset=${selectedAsset}&size=${selectedQuoteSizeTokens}`;
  const showShock = activeIndex >= shockIndex;
  const packetJson =
    mode === "live"
      ? JSON.stringify(livePacket(market), null, 2)
      : replayPacketJson;

  useEffect(() => {
    selectedAssetRef.current = selectedAsset;
  }, [selectedAsset]);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function pollScanner() {
      controller = new AbortController();
      try {
        const response = await fetch("/api/opportunities", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Scanner returned ${response.status}`);
        const nextScan = (await response.json()) as OpportunityScan;
        if (stopped) return;

        const nextDeltas: Partial<Record<MarketAsset, number>> = {};
        const nextEdges: Partial<Record<MarketAsset, number>> = {};
        for (const result of nextScan.results) {
          if (result.netEdgePct === null) continue;
          nextEdges[result.asset] = result.netEdgePct;
          const previous = previousEdgesRef.current[result.asset];
          if (previous !== undefined) {
            nextDeltas[result.asset] = result.netEdgePct - previous;
          }
        }
        previousEdgesRef.current = nextEdges;
        setEdgeDeltas(nextDeltas);
        setScan(nextScan);
        if (!initialScanAppliedRef.current && !manualSelectionRef.current) {
          const primary =
            nextScan.results.find((result) => result.actionable) ??
            nextScan.results.find((result) => result.tradable);
          if (primary) {
            initialScanAppliedRef.current = true;
            if (primary.asset !== selectedAssetRef.current) {
              selectedAssetRef.current = primary.asset;
              setMarket(null);
              setSelectedAsset(primary.asset);
            }
          }
        }
      } catch {
        if (stopped || controller.signal.aborted) return;
      } finally {
        if (!stopped) {
          timer = window.setTimeout(pollScanner, scannerPollIntervalMs);
        }
      }
    }

    void pollScanner();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function pollDiscovery() {
      controller = new AbortController();
      try {
        const response = await fetch("/api/discovery", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Discovery returned ${response.status}`);
        }
        const report = (await response.json()) as DiscoveryReport;
        if (!stopped) setDiscovery(report);
      } catch {
        if (stopped || controller.signal.aborted) return;
      } finally {
        if (!stopped) {
          timer = window.setTimeout(pollDiscovery, discoveryPollIntervalMs);
        }
      }
    }

    void pollDiscovery();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function pollFeed() {
      controller = new AbortController();
      try {
        const response = await fetch("/api/feed", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Feed returned ${response.status}`);
        const status = (await response.json()) as FeedStatus;
        if (stopped) return;

        setFeed(status);
      } catch {
        if (stopped || controller.signal.aborted) return;
        setFeed((previous) =>
          previous ?? {
            connected: false,
            source: "replay",
            chainId: 4663,
            blockNumber: null,
            latencyMs: null,
            checkedAt: new Date().toISOString(),
            assets: [],
            message: "Live feed temporarily unavailable; replay remains ready.",
          },
        );
      } finally {
        if (!stopped) timer = window.setTimeout(pollFeed, chainPollIntervalMs);
      }
    }

    void pollFeed();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function pollMarket() {
      controller = new AbortController();
      try {
        const response = await fetch(
          `/api/market?asset=${selectedAsset}&size=${selectedQuoteSizeTokens}`,
          {
          cache: "no-store",
          signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error(`Market returned ${response.status}`);
        const snapshot = (await response.json()) as MarketSnapshot;
        if (stopped) return;
        setMarket(snapshot);
      } catch {
        if (stopped || controller.signal.aborted) return;
        setMarket((previous) =>
          previous ?? {
            ...emptyMarketSnapshot(selectedAsset, selectedQuoteSizeTokens),
            observedAt: new Date().toISOString(),
          },
        );
      } finally {
        if (!stopped) timer = window.setTimeout(pollMarket, marketPollIntervalMs);
      }
    }

    void pollMarket();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [selectedAsset, selectedQuoteSizeTokens]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (activeIndex >= replayPoints.length - 1) {
        setPlaying(false);
      } else {
        setActiveIndex((index) => index + 1);
      }
    }, activeIndex >= replayPoints.length - 1 ? 0 : 480);
    return () => window.clearTimeout(timer);
  }, [activeIndex, playing]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function beginReplay() {
    setMode("replay");
    setActiveIndex(0);
    setPlaying(true);
  }

  function selectAsset(asset: MarketAsset) {
    manualSelectionRef.current = true;
    if (asset === selectedAsset) return;
    selectedAssetRef.current = asset;
    setMarket(null);
    setSelectedAsset(asset);
    setMode("live");
  }

  async function copyValue(value: string, kind: CopyKind) {
    try {
      if (!navigator.clipboard || !window.isSecureContext) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(value);
    } catch {
      copyWithTextarea(value);
    }
    setCopied(kind);
  }

  return (
    <main className="dashboard">
      <div className="shell">
        <header className="topbar">
          <div className="brand-nav">
            <a className="brand" href="#monitor" aria-label="BreakMaker home">
              <Image
                alt=""
                className="brand-mark"
                height={34}
                priority
                src="/breakmaker-logo.png"
                unoptimized
                width={34}
              />
              <span><strong>Break</strong>Maker</span>
            </a>
            <nav className="nav" aria-label="Primary navigation">
              <a href="#monitor">Route atlas</a>
              <a href="#evidence">Evidence</a>
              <a href="#api">API</a>
              <a href="#connect">Connect</a>
            </nav>
          </div>

          <div className="mode-switch" aria-label="Signal mode">
            <button
              className={mode === "live" ? "active" : ""}
              onClick={() => setMode("live")}
              aria-pressed={mode === "live"}
              type="button"
            >
              LIVE
            </button>
            <button
              className={mode === "replay" ? "active" : ""}
              onClick={() => setMode("replay")}
              aria-pressed={mode === "replay"}
              type="button"
            >
              REPLAY
            </button>
          </div>

          <div className="stream-status" aria-live="polite">
            <span className={`status-dot ${feed?.connected ? "" : "loading"}`} />
            <div className="stream-copy">
              <strong>
                {feed?.connected
                  ? "Robinhood mainnet connected"
                  : feed
                    ? "Replay engine connected"
                    : "Connecting to Robinhood Chain"}
              </strong>
              <span>
                {feed?.blockNumber
                  ? `Block ${feed.blockNumber.toLocaleString()} · ${feed.latencyMs}ms`
                  : "Checking chain and token registry"}
              </span>
            </div>
          </div>
        </header>

        <section id="monitor">
          {mode === "live" ? (
            <RouteAtlas
              copied={copied === "json"}
              discovery={discovery}
              edgeDeltas={edgeDeltas}
              liveApiPath={liveApiPath}
              market={market}
              onCopyEvidence={() => void copyValue(packetJson, "json")}
              onSelect={selectAsset}
              scan={scan}
              selectedAsset={selectedAsset}
              tokenUrl={tokenUrl}
            />
          ) : (
            <>
              <div className="dashboard-intro">
                <div>
                  <h1 className="dashboard-title" id="main-heading">
                    NVDA dislocation replay
                  </h1>
                  <p>
                    Inspect an illustrative stock-token break against normalized
                    fair value.
                  </p>
                </div>
                <div className="refresh-summary">
                  <span>Replay state</span>
                  <strong>{current.label}</strong>
                  <small>illustrative evidence</small>
                </div>
              </div>
              <div className="workspace">
                <div className="main-column">
                <div className="alert-strip" aria-live="assertive">
                  <AlertTriangle className="alert-icon" size={25} />
                  <span className="alert-label">LATEST REPLAY</span>
                  <strong className="alert-kind">
                    {showShock ? "PREMIUM DISLOCATION" : "MONITORING"}
                  </strong>
                  <span className="alert-market">NVDA · Robinhood Token</span>
                  <span className="observation-clock">
                    <strong>{current.label}</strong>
                    <span>observation</span>
                  </span>
                </div>
                <ReplayMarketPanel
                  activeIndex={activeIndex}
                  beginReplay={beginReplay}
                  current={current}
                  showShock={showShock}
                />
                <EvidenceLedger />
                </div>
                <aside className="inspector" aria-labelledby="packet-heading">
              <div className="panel-title">
                    <h2 id="packet-heading">Replay proof</h2>
                    <span>Illustrative replay</span>
              </div>
              <div className="proof-summary">
                    <h3>SELL NVDA TOKEN</h3>
                <p>
                      Illustrative sell-side dislocation: executable token quote
                      exceeds normalized fair value.
                </p>
              </div>
              <dl className="proof-facts">
                <div>
                      <dt>Action</dt>
                      <dd>sell</dd>
                </div>
                <div>
                      <dt>Gross edge</dt>
                      <dd className="positive">
                        +{replaySignal.premium_pct.toFixed(2)}%
                  </dd>
                </div>
                <div>
                      <dt>Fair value</dt>
                      <dd>${replaySignal.fair_value_usd.toFixed(2)}</dd>
                </div>
                <div>
                      <dt>Confidence</dt>
                      <dd>{replaySignal.confidence}%</dd>
                </div>
              </dl>
              <details className="developer-proof">
                <summary>
                  <Code2 size={14} /> Developer evidence
                </summary>
                <pre>{packetJson}</pre>
              </details>
              <div className="button-row decision-actions">
                <button
                  className="action-button"
                      onClick={() => void copyValue(packetJson, "json")}
                  type="button"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                      {copied === "json" ? "JSON copied" : "Copy JSON"}
                </button>
                <a
                  className="action-button"
                  href={tokenUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ShieldCheck size={15} />
                  Verify token onchain
                </a>
              </div>
                </aside>
              </div>
            </>
          )}
        </section>

        <EndpointRail />
        <ConnectPanel
          copied={copied}
          mode={connectMode}
          onCopy={(value) => void copyValue(value, "agent")}
          onModeChange={setConnectMode}
        />
      </div>
      {copied ? (
        <div className="toast" role="status">
          {copied === "curl"
            ? "Curl command copied"
            : copied === "agent"
              ? "Agent example copied"
              : "Evidence JSON copied"}
        </div>
      ) : null}
    </main>
  );
}

function ReplayMarketPanel({
  activeIndex,
  beginReplay,
  current,
  showShock,
}: {
  activeIndex: number;
  beginReplay: () => void;
  current: RwaPoint;
  showShock: boolean;
}) {
  return (
    <section className="chart-panel" aria-labelledby="chart-heading">
      <div className="chart-header">
        <h2 id="chart-heading">Token quote vs normalized fair value (USD)</h2>
        <div className="legend" aria-label="Chart legend">
          <span>
            <i className="legend-token" /> Token quote
          </span>
          <span>
            <i className="legend-fair" /> Fair value
          </span>
        </div>
      </div>
      <div className="chart-body">
        <div className="chart-wrap">
          <PremiumChart
            activeIndex={activeIndex}
            points={replayPoints}
          />
          <div className="replay-controls">
            <button onClick={beginReplay} type="button">
              <Play size={11} /> Replay dislocation
            </button>
            <div className="replay-track" aria-hidden="true">
              <span
                className="replay-progress"
                style={{
                  width: `${(activeIndex / (replayPoints.length - 1)) * 100}%`,
                }}
              />
            </div>
            <span className="replay-time">{current.label.slice(-5)}</span>
          </div>
        </div>
        <div className="chart-stat-rail">
          <div className="chart-stat">
            <label>Executable token quote</label>
            <div className="price-shift">${current.tokenPrice.toFixed(2)}</div>
            <div className="delta">
              {showShock
                ? `+${current.premiumPct.toFixed(2)}% premium`
                : "inside threshold"}
            </div>
          </div>
          <div className="chart-stat">
            <label>Normalized fair value</label>
            <div className="fair-value">${current.fairValue.toFixed(2)}</div>
          </div>
          <div className="chart-stat">
            <label>Confidence</label>
            <div className="confidence">
              {showShock ? replaySignal.confidence : 41}%
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function EvidenceLedger() {
  return (
    <section className="ledger" id="evidence" aria-labelledby="evidence-heading">
      <h2 id="evidence-heading">Evidence ledger · replay</h2>
      <div className="ledger-scroll">
        <table>
          <thead>
            <tr>
              <th>Time (UTC)</th>
              <th>Signal</th>
              <th>Asset</th>
              <th>Premium</th>
              <th>Oracle age</th>
              <th>Confidence</th>
              <th>Contract proof</th>
            </tr>
          </thead>
          <tbody>
            {evidenceRows.map((row) => (
              <tr key={`${row.time}-${row.signal}`}>
                <td>{row.time}</td>
                <td className={`signal-${row.tone}`}>{row.signal}</td>
                <td>{row.asset}</td>
                <td className={row.premium.startsWith("+") ? "positive" : ""}>
                  {row.premium}
                </td>
                <td>{row.oracleAge}</td>
                <td className="confidence-cell">{row.confidence}%</td>
                <td>
                  <a
                    href={tokenExplorerUrl(row.contract)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {shortAddress(row.contract)} <ExternalLink size={9} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="source-note">
        <span>
          <strong>Disclosure:</strong> illustrative anomaly replay using real,
          canonical Robinhood Stock Token contracts; no trade is executed.
        </span>
        <span>Live chain and registry connectivity are reported separately.</span>
      </div>
    </section>
  );
}

function EndpointRail() {
  return (
    <section className="endpoint-row" id="api" aria-label="Risk API status">
      <div className="endpoint-cell">
        <span className="endpoint-icon">
          <Code2 size={21} />
        </span>
        <div className="endpoint-copy">
          <label>Risk endpoint</label>
          <strong>
            {x402Enabled
              ? "GET /api/signal/latest · 0.005 USDC · x402"
              : "GET /api/signal/latest · FREE PREVIEW"}
          </strong>
        </div>
      </div>
      <div className="endpoint-cell">
        <Activity color="var(--cyan)" size={17} />
        <div className="endpoint-copy">
          <label>Response</label>
          <span className="cyan">application/json</span>
        </div>
      </div>
      <div className="endpoint-cell">
        <Radio color="var(--cyan)" size={17} />
        <div className="endpoint-copy">
          <label>Settlement</label>
          <span>
            {x402Enabled ? "Solana devnet · exact" : "Temporarily disabled"}
          </span>
        </div>
      </div>
      <div className="endpoint-cell">
        <span className="status-dot" />
        <div className="endpoint-copy">
          <label>Status</label>
          <span className="ok">
            {x402Enabled ? "402 PAYWALL ACTIVE" : "200 FREE ACCESS"}
          </span>
        </div>
      </div>
    </section>
  );
}

const agentExample = `const origin = "https://var-agent.vercel.app";
async function getActionableEvidence() {
  const scan = await fetch(\`\${origin}/api/opportunities\`).then(r => r.json());
  const target = scan.results.find(result =>
    result.classification === "actionable" &&
    result.confirmationStatus === "confirmed"
  );

  if (!target) return { status: "no_actionable_opportunity" };

  const url = new URL("/api/signal/latest", origin);
  url.searchParams.set("asset", target.asset);
  url.searchParams.set("size", String(target.quoteSizeTokens));

  const response = await fetch(url);
  const evidence = await response.json();
  if (!response.ok || evidence.status !== "ready" || !evidence.signal) {
    return { status: "rejected", evidence };
  }

  return { status: "actionable", evidence };
}

console.log(await getActionableEvidence());`;

function ConnectPanel({
  copied,
  mode,
  onCopy,
  onModeChange,
}: {
  copied: CopyKind | null;
  mode: "human" | "agent";
  onCopy: (value: string) => void;
  onModeChange: (mode: "human" | "agent") => void;
}) {
  return (
    <section className="connect-panel" id="connect" aria-labelledby="connect-heading">
      <div className="connect-heading">
        <div>
          <h2 id="connect-heading">Connect to BreakMaker</h2>
          <p>
            Humans inspect the ranked evidence. Agents consume the same
            evidence through a deterministic two-request contract.
          </p>
        </div>
        <div className="connect-tabs" aria-label="Connection instructions">
          <button
            className={mode === "human" ? "active" : ""}
            onClick={() => onModeChange("human")}
            aria-pressed={mode === "human"}
            type="button"
          >
            <UserRound size={14} /> Human
          </button>
          <button
            className={mode === "agent" ? "active" : ""}
            onClick={() => onModeChange("agent")}
            aria-pressed={mode === "agent"}
            type="button"
          >
            <Bot size={14} /> Agent
          </button>
        </div>
      </div>

      {mode === "human" ? (
        <div className="connect-human">
          <ol className="connect-steps">
            <li>
              <span>01</span>
              <div>
                <strong>Start with the ranked scanner</strong>
                <p>
                  Actionable means a confirmed net edge of at least 2%. Watch
                  is informative. Blocked evidence must not be used.
                </p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>Select the market</strong>
                <p>
                  BreakMaker re-quotes the exact winning size and shows the
                  executable bid, ask, reference value, and source age.
                </p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>Check every safety gate</strong>
                <p>
                  Confirm the oracle, sequencer, token state, route, and
                  corporate-action checks before trusting the packet.
                </p>
              </div>
            </li>
            <li>
              <span>04</span>
              <div>
                <strong>Open or copy the evidence</strong>
                <p>
                  Use Open live JSON or Copy curl. BreakMaker detects and
                  explains opportunities; it does not execute trades.
                </p>
              </div>
            </li>
          </ol>
          <div className="connect-callout">
            <ShieldCheck size={20} />
            <div>
              <strong>Evidence, not a promise</strong>
              <p>
                An independent reference is not an executable hedge. Revalidate
                immediately before any external execution.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="connect-agent">
          <div className="agent-contract">
            <div className="agent-contract-heading">
              <div>
                <strong>Two-request agent contract</strong>
                <span>
                  Poll discovery at the returned refresh interval, then fetch
                  exact-size evidence.
                </span>
              </div>
              <button onClick={() => onCopy(agentExample)} type="button">
                {copied === "agent" ? <Check size={14} /> : <Copy size={14} />}
                {copied === "agent" ? "Copied" : "Copy example"}
              </button>
            </div>
            <pre><code>{agentExample}</code></pre>
          </div>
          <div className="agent-rules">
            <h3>Required decision gates</h3>
            <ul>
              <li>
                Select only <code>actionable</code> plus{" "}
                <code>confirmed</code>.
              </li>
              <li>
                Respect <code>refreshAfterSeconds</code>; do not hammer the
                scanner.
              </li>
              <li>
                Require HTTP 200, <code>status: ready</code>, and a non-null{" "}
                <code>signal</code>.
              </li>
              <li>
                Match the asset and exact quote size from discovery to
                evidence.
              </li>
              <li>
                Never act on stale, blocked, paused, failed, or null evidence.
              </li>
            </ul>
            <div className="agent-links">
              <a href="/openapi.json" target="_blank" rel="noreferrer">
                <FileJson size={14} /> OpenAPI
              </a>
              <a href="/llms.txt" target="_blank" rel="noreferrer">
                <Code2 size={14} /> llms.txt
              </a>
              <a
                href="/.well-known/breakmaker.json"
                target="_blank"
                rel="noreferrer"
              >
                <Bot size={14} /> Agent manifest
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function tokenExplorerUrl(address: string) {
  return `https://robinhoodchain.blockscout.com/token/${address}`;
}

function shortAddress(value: string): string {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function copyWithTextarea(value: string) {
  const field = document.createElement("textarea");
  field.value = value;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  document.execCommand("copy");
  field.remove();
}

function livePacket(market: MarketSnapshot | null) {
  if (!market) return { signal: null, status: "connecting" };
  return {
    signal: market.opportunity,
    status: market.status,
    observed_at: market.observedAt,
    message: market.message,
    market: {
      asset: market.asset,
      asset_class: market.assetClass,
      session: market.sessionLabel,
      executable_bid_usd: market.venue.bidUsd,
      executable_ask_usd: market.venue.askUsd,
      normalized_fair_value_usd: market.oracle.normalizedFairValueUsd,
      oracle_age_seconds: market.oracle.ageSeconds,
      oracle_network: market.oracle.network,
      oracle_chain_id: market.oracle.chainId,
      sequencer_up: market.oracle.sequencerUp,
      sequencer_grace_period_passed:
        market.oracle.sequencerGracePeriodPassed,
      ui_multiplier: market.tokenState.uiMultiplier,
      robinhood_block: market.chain.blockNumber,
    },
  };
}

function emptyMarketSnapshot(
  asset: MarketAsset,
  quoteSizeTokens: number = MARKET_ASSETS[asset].quoteSizeTokens,
): MarketSnapshot {
  const config = MARKET_ASSETS[asset];
  return {
    status: "upstream_error",
    observedAt: new Date(0).toISOString(),
    message: "The live market endpoint is temporarily unavailable. No signal emitted.",
    asset,
    assetClass: config.assetClass,
    sessionLabel: config.sessionLabel,
    tokenAddress: config.tokenAddress,
    quoteAsset: "USDG",
    quoteAssetAddress: USDG_TOKEN_ADDRESS,
    quoteSizeTokens,
    chain: { chainId: 4663, blockNumber: null },
    venue: {
      name: "Uniswap",
      executable: false,
      bidUsd: null,
      askUsd: null,
      midpointUsd: null,
      spreadPct: null,
      bidRouting: null,
      askRouting: null,
      bidRequestId: null,
      askRequestId: null,
    },
    oracle: {
      name: config.oracleName,
      chainId:
        config.oracleNetwork === "ethereum"
          ? 1
          : config.oracleNetwork === "optimism"
            ? 10
            : config.oracleNetwork === "bnb"
              ? 56
              : 42161,
      network: config.oracleNetwork,
      networkName:
        config.oracleNetwork === "ethereum"
          ? "Ethereum"
          : config.oracleNetwork === "optimism"
            ? "Optimism"
            : config.oracleNetwork === "bnb"
              ? "BNB Chain"
              : "Arbitrum",
      sequencerRequired:
        config.oracleNetwork === "arbitrum" ||
        config.oracleNetwork === "optimism",
      address: config.oracleAddress,
      priceUsd: null,
      normalizedFairValueUsd: null,
      updatedAt: null,
      ageSeconds: null,
      maxAgeSeconds: config.oracleMaxAgeSeconds,
      stale: true,
      sequencerUp: null,
      sequencerGracePeriodPassed: false,
      sequencerStartedAt: null,
    },
    tokenState: {
      uiMultiplier: null,
      newUIMultiplier: null,
      effectiveAt: null,
      oraclePaused: null,
      tokenPaused: null,
      corporateActionPending: false,
    },
    opportunity: null,
  };
}
