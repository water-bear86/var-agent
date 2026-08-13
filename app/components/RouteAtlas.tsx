"use client";

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CircleDashed,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Network,
  Radio,
  ScanSearch,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import {
  MARKET_ASSETS,
  MARKET_ASSET_SYMBOLS,
  type MarketAsset,
} from "../../lib/assets";
import type {
  DiscoveryReport,
  MarketSnapshot,
  OpportunityScan,
  OpportunityScanResult,
} from "../../lib/types";

type EdgeDeltas = Partial<Record<MarketAsset, number>>;
type RouteState = "verified" | "broken" | "waiting" | "watch" | "actionable";
type QueueKind =
  | "closest"
  | "strengthened"
  | "route-lost"
  | "stale"
  | "discovery";

export function RouteAtlas({
  copied,
  discovery,
  edgeDeltas,
  liveApiPath,
  market,
  onCopyEvidence,
  onSelect,
  scan,
  selectedAsset,
  tokenUrl,
}: {
  copied: boolean;
  discovery: DiscoveryReport | null;
  edgeDeltas: EdgeDeltas;
  liveApiPath: string;
  market: MarketSnapshot | null;
  onCopyEvidence: () => void;
  onSelect: (asset: MarketAsset) => void;
  scan: OpportunityScan | null;
  selectedAsset: MarketAsset;
  tokenUrl: string;
}) {
  const results = scan?.results ?? placeholderResults();
  const selectedResult =
    results.find((result) => result.asset === selectedAsset) ?? results[0];
  const closest =
    results.find((result) => result.actionable) ??
    results.find((result) => result.tradable && result.netEdgePct !== null);
  const atlasRows = priorityRows(results, selectedAsset);
  const status = scan?.actionableCount
    ? `${scan.actionableCount} actionable ${
        scan.actionableCount === 1 ? "break" : "breaks"
      }`
    : "No actionable break right now";

  return (
    <div className="route-workspace">
      <section className="route-main" aria-labelledby="route-atlas-heading">
        <div className="route-summary">
          <div className="route-title">
            <div>
              <span className="route-eyebrow">LIVE SCANNER</span>
              <h1 id="route-atlas-heading">Route atlas</h1>
            </div>
          </div>
          <div className="route-current">
            <h2>{status}</h2>
            <p>
              {closest
                ? `${closest.asset} is closest. Follow each market from independent reference to executable depth.`
                : "BreakMaker is checking independent references, token state, and executable depth."}
            </p>
          </div>
          <div className="route-summary-edge" aria-live="polite">
            <span>Closest net edge</span>
            <strong>{formatSigned(closest?.netEdgePct)}</strong>
            <small>
              {closest?.distanceToAlertPct === null ||
              closest?.distanceToAlertPct === undefined
                ? "awaiting eligible route"
                : `${closest.asset} · ${closest.distanceToAlertPct.toFixed(2)} pts to trigger`}
            </small>
          </div>
        </div>

        <div className="route-meta" aria-label="Scanner status">
          <div>
            <Radio size={13} aria-hidden="true" />
            <strong>
              {scan
                ? `${scan.tradableCount}/${scan.scannedAssets} tradable`
                : "Scanning eligible markets"}
            </strong>
            <span>
              {scan
                ? `${scan.confirmedCount} depth-confirmed`
                : "Waiting for first sweep"}
            </span>
          </div>
          <div>
            <Activity size={13} aria-hidden="true" />
            <strong>
              {scan
                ? `Batch ${scan.rotation.batch}/${scan.rotation.batchCount}`
                : "Batch —"}
            </strong>
            <span>
              {scan
                ? `${scan.refreshAfterSeconds}s rolling refresh`
                : "15s target cadence"}
            </span>
          </div>
          <div>
            <ScanSearch size={13} aria-hidden="true" />
            <strong>Daily discovery</strong>
            <span>{discoveryStatus(discovery)}</span>
          </div>
          <a href="/api/opportunities" rel="noreferrer" target="_blank">
            <Code2 size={13} aria-hidden="true" />
            Scanner JSON
          </a>
        </div>

        <div className="atlas-panel">
          <div className="atlas-legend" aria-label="Route columns">
            <div className="atlas-legend-cell">
              <Database size={14} aria-hidden="true" />
              Independent data
            </div>
            <div className="atlas-legend-cell">
              <ShieldCheck size={14} aria-hidden="true" />
              Robinhood token
            </div>
            <div className="atlas-legend-cell atlas-legend-execution">
              <span>
                <Waypoints size={14} aria-hidden="true" />
                Execution
              </span>
              <div className="atlas-state-key" aria-label="Route state key">
                <span className="key-verified">verified</span>
                <span className="key-broken">broken</span>
                <span className="key-waiting">unavailable</span>
              </div>
            </div>
          </div>

          <div className="atlas-routes" aria-label="Ranked market routes">
            {atlasRows.map((result) => {
              const stages = deriveRouteStages(result);
              const selected = result.asset === selectedAsset;
              const delta = edgeDeltas[result.asset];
              const flowState =
                stages.reference === "broken" ||
                stages.token === "broken" ||
                stages.route === "broken" ||
                stages.depth === "broken"
                  ? "broken"
                  : stages.reference === "waiting" ||
                      stages.token === "waiting" ||
                      stages.route === "waiting" ||
                      stages.depth === "waiting"
                    ? "waiting"
                    : "verified";

              return (
                <button
                  aria-label={routeAriaLabel(result)}
                  aria-pressed={selected}
                  className={`atlas-route route-${flowState} ${
                    selected ? "selected" : ""
                  }`}
                  key={result.asset}
                  onClick={() => onSelect(result.asset)}
                  type="button"
                >
                  <span className={`route-rank ${stages.reference}`} aria-hidden="true">
                    {result.rank > 0 ? result.rank : "·"}
                  </span>
                  <span className={`route-source ${stages.reference}`}>
                    <Network size={21} strokeWidth={1.4} aria-hidden="true" />
                    <span>
                      <small>{networkLabel(result.asset)}</small>
                      <strong>{formatUsd(result.fairValueUsd)}</strong>
                      <em>{result.fairValueUsd === null ? "reference" : "fair"}</em>
                    </span>
                  </span>
                  <span className={`route-trace ${stages.reference}`} aria-hidden="true">
                    <ArrowRight size={13} />
                    <small>{result.rank > 0 ? `#${result.rank}` : "··"}</small>
                  </span>
                  <span className={`route-token ${stages.token}`}>
                    <strong>{result.asset}</strong>
                    <em>{MARKET_ASSETS[result.asset].sessionLabel}</em>
                  </span>
                  <span
                    className={`route-flow ${flowState}`}
                    aria-hidden="true"
                  >
                    <span />
                  </span>
                  <span className={`route-execution ${stages.depth}`}>
                    <small>{executionLabel(result)}</small>
                    <strong>{formatSigned(result.netEdgePct)}</strong>
                    <em>{deltaLabel(delta)}</em>
                  </span>
                  <span className={`route-outcome ${stages.edge}`}>
                    {routeOutcome(result)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <OpportunityQueue
          discovery={discovery}
          edgeDeltas={edgeDeltas}
          onSelect={onSelect}
          results={results}
        />
      </section>

      <RouteEvidence
        copied={copied}
        liveApiPath={liveApiPath}
        market={market}
        onCopyEvidence={onCopyEvidence}
        result={selectedResult}
        tokenUrl={tokenUrl}
      />
    </div>
  );
}

function RouteEvidence({
  copied,
  liveApiPath,
  market,
  onCopyEvidence,
  result,
  tokenUrl,
}: {
  copied: boolean;
  liveApiPath: string;
  market: MarketSnapshot | null;
  onCopyEvidence: () => void;
  result: OpportunityScanResult;
  tokenUrl: string;
}) {
  const stages = deriveRouteStages(result);
  const confirmedBand = largestConfirmedBand(result);
  const estimatedNetUsd =
    confirmedBand?.netEdgePct === null ||
    confirmedBand?.netEdgePct === undefined ||
    confirmedBand.notionalUsd === null
      ? null
      : (confirmedBand.notionalUsd * confirmedBand.netEdgePct) / 100;
  const stageRows = [
    {
      label: "Source",
      state: stages.reference,
      value: networkLabel(result.asset),
      detail: market?.oracle.name ?? MARKET_ASSETS[result.asset].oracleName,
    },
    {
      label: "Reference",
      state: stages.reference,
      value: formatUsd(market?.oracle.normalizedFairValueUsd ?? result.fairValueUsd),
      detail:
        result.oracleAgeSeconds === null
          ? "freshness unavailable"
          : `${result.oracleAgeSeconds}s old`,
    },
    {
      label: "Token",
      state: stages.token,
      value: result.asset,
      detail: shortAddress(
        market?.tokenAddress ?? MARKET_ASSETS[result.asset].tokenAddress,
      ),
    },
    {
      label: "Route",
      state: stages.route,
      value: result.tradable ? "Uniswap verified" : statusLabel(result.status),
      detail:
        result.bidUsd === null || result.askUsd === null
          ? "no two-sided executable quote"
          : `${formatUsd(result.bidUsd)} bid · ${formatUsd(result.askUsd)} ask`,
    },
    {
      label: "Depth",
      state: stages.depth,
      value:
        confirmedBand === null
          ? confirmationLabel(result)
          : `${formatUsd(confirmedBand.notionalUsd)} confirmed`,
      detail:
        confirmedBand === null
          ? "waiting for an executable size band"
          : `${formatTokenSize(confirmedBand.quoteSizeTokens)} ${result.asset}`,
    },
    {
      label: "Edge",
      state: stages.edge,
      value: formatSigned(result.netEdgePct),
      detail:
        estimatedNetUsd === null
          ? result.message
          : `${formatUsd(estimatedNetUsd)} estimated net at confirmed size`,
    },
  ];

  return (
    <aside className="route-evidence" id="evidence" aria-labelledby="route-evidence-heading">
      <div className="evidence-heading">
        <div>
          <span>SELECTED EVIDENCE ROUTE</span>
          <h2 id="route-evidence-heading">{result.asset}</h2>
          <strong className="evidence-selected-edge">
            {formatSigned(result.netEdgePct)} net edge
          </strong>
        </div>
        <span className={`evidence-state ${stages.edge}`}>
          {routeOutcome(result)}
        </span>
      </div>
      <p className="evidence-message">{result.message}</p>

      <ol className="evidence-path">
        {stageRows.map((stage) => (
          <li className={stage.state} key={stage.label}>
            <span className="evidence-node" aria-hidden="true">
              {stage.state === "verified" || stage.state === "actionable" ? (
                <Check size={12} />
              ) : stage.state === "broken" ? (
                <AlertTriangle size={12} />
              ) : (
                <CircleDashed size={12} />
              )}
            </span>
            <div>
              <small>{stage.label}</small>
              <strong>{stage.value}</strong>
              <p>{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <dl className="evidence-metrics">
        <div>
          <dt>Largest confirmed</dt>
          <dd>
            {confirmedBand === null ? "—" : formatUsd(confirmedBand.notionalUsd)}
          </dd>
        </div>
        <div>
          <dt>Estimated net</dt>
          <dd>{estimatedNetUsd === null ? "—" : formatUsd(estimatedNetUsd)}</dd>
        </div>
        <div>
          <dt>Quote size</dt>
          <dd>
            {formatTokenSize(result.quoteSizeTokens)} {result.asset}
          </dd>
        </div>
        <div>
          <dt>Execution venue</dt>
          <dd>Uniswap</dd>
        </div>
      </dl>

      <div className="evidence-actions">
        <button onClick={onCopyEvidence} type="button">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Evidence copied" : "Copy evidence"}
        </button>
        <a href={liveApiPath} rel="noreferrer" target="_blank">
          <Code2 size={14} />
          Open live JSON
        </a>
        <a href={tokenUrl} rel="noreferrer" target="_blank">
          <ExternalLink size={14} />
          Verify token
        </a>
      </div>
    </aside>
  );
}

function OpportunityQueue({
  discovery,
  edgeDeltas,
  onSelect,
  results,
}: {
  discovery: DiscoveryReport | null;
  edgeDeltas: EdgeDeltas;
  onSelect: (asset: MarketAsset) => void;
  results: OpportunityScanResult[];
}) {
  const closest = results.find(
    (result) => result.tradable && result.netEdgePct !== null,
  );
  const strengthened = results
    .filter((result) => (edgeDeltas[result.asset] ?? 0) > 0)
    .sort(
      (left, right) =>
        (edgeDeltas[right.asset] ?? 0) - (edgeDeltas[left.asset] ?? 0),
    )[0];
  const routeLost = results.find(
    (result) =>
      result.status === "no_quote" || result.status === "configuration_error",
  );
  const stale = results.find((result) => result.status === "stale_oracle");
  const newCandidate = discovery?.candidates.find(
    (candidate) => candidate.readyForReview && !candidate.registered,
  );
  const items: Array<{
    asset: MarketAsset | null;
    detail: string;
    kind: QueueKind;
    title: string;
    value: string;
  }> = [
    {
      asset: closest?.asset ?? null,
      detail: closest
        ? `${closest.bestSide?.toUpperCase() ?? "—"} side · ${
            closest.confirmationStatus
          }`
        : "No executable route yet",
      kind: "closest",
      title: "Closest to break",
      value: closest
        ? `${closest.asset} ${formatSigned(closest.netEdgePct)}`
        : "Awaiting route",
    },
    {
      asset: strengthened?.asset ?? null,
      detail: strengthened
        ? "since the previous scanner sweep"
        : "Requires two consecutive scans",
      kind: "strengthened",
      title: "Newly strengthened",
      value: strengthened
        ? `${strengthened.asset} +${(edgeDeltas[strengthened.asset] ?? 0).toFixed(2)} pts`
        : "Awaiting second scan",
    },
    {
      asset: routeLost?.asset ?? null,
      detail: routeLost?.message ?? "All known execution routes responding",
      kind: "route-lost",
      title: "Route lost",
      value: routeLost?.asset ?? "None",
    },
    {
      asset: stale?.asset ?? null,
      detail:
        stale?.oracleAgeSeconds === null || stale?.oracleAgeSeconds === undefined
          ? "No stale reference detected"
          : `${stale.oracleAgeSeconds}s old`,
      kind: "stale",
      title: "Stale reference",
      value: stale?.asset ?? "None",
    },
    {
      asset: null,
      detail: newCandidate?.reason ?? discoveryStatus(discovery),
      kind: "discovery",
      title: "New discovery",
      value: newCandidate?.symbol ?? "Review queue clear",
    },
  ];

  return (
    <section className="opportunity-queue" aria-labelledby="queue-heading">
      <div className="queue-heading">
        <div>
          <span>ROLLING CHANGE LOG</span>
          <h2 id="queue-heading">Opportunity queue</h2>
        </div>
        <small>Only depth-confirmed breaks become actionable</small>
      </div>
      <div className="queue-items">
        {items.map((item) => {
          const content = (
            <>
              <span>{item.title}</span>
              <strong>{item.value}</strong>
              <small>{item.detail}</small>
            </>
          );

          return item.asset ? (
            <button
              className={`queue-item ${item.kind}`}
              key={item.kind}
              onClick={() => onSelect(item.asset as MarketAsset)}
              type="button"
            >
              {content}
            </button>
          ) : (
            <div className={`queue-item ${item.kind}`} key={item.kind}>
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function deriveRouteStages(result: OpportunityScanResult): {
  depth: RouteState;
  edge: RouteState;
  reference: RouteState;
  route: RouteState;
  token: RouteState;
} {
  const referenceBroken = [
    "stale_oracle",
    "sequencer_unavailable",
    "upstream_error",
  ].includes(result.status);
  const tokenBroken = ["paused", "corporate_action_pending"].includes(
    result.status,
  );
  const routeBroken = ["no_quote", "configuration_error"].includes(
    result.status,
  );

  return {
    reference: referenceBroken
      ? "broken"
      : result.fairValueUsd === null
        ? "waiting"
        : "verified",
    token: tokenBroken ? "broken" : "verified",
    route: routeBroken
      ? "broken"
      : result.tradable
        ? "verified"
        : "waiting",
    depth:
      result.confirmationStatus === "confirmed"
        ? "verified"
        : result.confirmationStatus === "failed"
          ? "broken"
          : "waiting",
    edge: result.actionable
      ? "actionable"
      : result.tradable
        ? "watch"
        : "waiting",
  };
}

function priorityRows(
  results: OpportunityScanResult[],
  selectedAsset: MarketAsset,
) {
  const selected = results.find((result) => result.asset === selectedAsset);
  const priority = [
    ...(selected ? [selected] : []),
    ...results.filter((result) => result.asset !== selectedAsset),
  ];
  return priority.slice(0, 4);
}

function largestConfirmedBand(result: OpportunityScanResult) {
  return (
    [...result.quoteBands]
      .filter((band) => band.status === "confirmed")
      .sort((left, right) => right.notionalUsd - left.notionalUsd)[0] ?? null
  );
}

function placeholderResults(): OpportunityScanResult[] {
  return MARKET_ASSET_SYMBOLS.map((asset) => {
    const config = MARKET_ASSETS[asset];
    return {
      rank: 0,
      asset,
      assetClass: config.assetClass,
      sessionLabel: config.sessionLabel,
      status: "upstream_error",
      tradable: false,
      actionable: false,
      classification: "blocked",
      bestSide: null,
      bestEdgePct: null,
      estimatedCostsPct: null,
      netEdgePct: null,
      distanceToAlertPct: null,
      bidUsd: null,
      askUsd: null,
      fairValueUsd: null,
      spreadPct: null,
      quoteSizeTokens: config.quoteSizeTokens,
      oracleAgeSeconds: null,
      confirmationStatus: "broad",
      confirmedNotionalUsd: null,
      quoteBands: [],
      observedAt: new Date(0).toISOString(),
      message: "Waiting for ranked market scan.",
    };
  });
}

function executionLabel(result: OpportunityScanResult) {
  if (!result.tradable) return statusLabel(result.status);
  if (result.confirmationStatus === "confirmed") {
    return `${formatUsd(result.confirmedNotionalUsd)} depth`;
  }
  return "Broad quote only";
}

function confirmationLabel(result: OpportunityScanResult) {
  if (result.confirmationStatus === "failed") return "Depth failed";
  if (result.confirmationStatus === "broad") return "Broad quote only";
  return "Depth unavailable";
}

function routeOutcome(result: OpportunityScanResult) {
  if (result.actionable) return "ACTIONABLE";
  if (result.tradable) return "WATCH";
  return "BLOCKED";
}

function statusLabel(status: OpportunityScanResult["status"]) {
  return status.replaceAll("_", " ");
}

function networkLabel(asset: MarketAsset) {
  const network = MARKET_ASSETS[asset].oracleNetwork;
  return network === "bnb"
    ? "BNB Chain"
    : `${network.charAt(0).toUpperCase()}${network.slice(1)}`;
}

function deltaLabel(value: number | undefined) {
  if (value === undefined) return "change pending";
  if (Math.abs(value) < 0.005) return "unchanged";
  return `${value > 0 ? "▲" : "▼"} ${Math.abs(value).toFixed(2)} pts`;
}

function discoveryStatus(discovery: DiscoveryReport | null) {
  if (!discovery) return "checking new references";
  if (discovery.newCandidates > 0) {
    return `${discovery.newCandidates} candidate${
      discovery.newCandidates === 1 ? "" : "s"
    } for review`;
  }
  return `checked ${formatUtc(discovery.checkedAt)}`;
}

function routeAriaLabel(result: OpportunityScanResult) {
  return `${result.asset}: ${networkLabel(result.asset)} reference, ${statusLabel(
    result.status,
  )}, ${routeOutcome(result)}, ${formatSigned(result.netEdgePct)} net edge`;
}

function formatSigned(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatUsd(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  const maximumFractionDigits = Math.abs(value) < 1 ? 4 : 2;
  return `$${value.toLocaleString(undefined, { maximumFractionDigits })}`;
}

function formatTokenSize(value: number) {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: value < 1 ? 6 : 3,
  });
}

function formatUtc(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return `${date.toISOString().slice(11, 16)} UTC`;
}

function shortAddress(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}
