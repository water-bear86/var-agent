"use client";

import { Code2, Radio, ScanSearch } from "lucide-react";
import { useState } from "react";
import {
  MARKET_ASSETS,
  MARKET_ASSET_SYMBOLS,
  type MarketAsset,
} from "../../lib/assets";
import type {
  OpportunityScan,
  OpportunityScanResult,
} from "../../lib/types";

const placeholderScanResults: OpportunityScanResult[] =
  MARKET_ASSET_SYMBOLS.map((asset) => {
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

export function OpportunityTable({
  onSelect,
  scan,
  selectedAsset,
}: {
  onSelect: (asset: MarketAsset) => void;
  scan: OpportunityScan | null;
  selectedAsset: MarketAsset;
}) {
  const [filter, setFilter] = useState<
    "all" | "tradable" | "watch" | "actionable"
  >("all");
  const results = scan?.results ?? placeholderScanResults;
  const visibleResults = results.filter((result) => {
    if (filter === "tradable") return result.tradable;
    if (filter === "watch") return result.classification === "watch";
    if (filter === "actionable") return result.actionable;
    return true;
  });

  return (
    <section
      className="opportunity-scanner"
      aria-labelledby="scanner-heading"
    >
      <div className="scanner-heading-row">
        <div>
          <h2 id="scanner-heading">
            <ScanSearch aria-hidden="true" size={14} />
            Opportunity scanner
          </h2>
          <p>Net executable edge after the safety buffer, ranked across every eligible market.</p>
        </div>
        <div className="scanner-tools">
          <div
            className={`scanner-health${
              !scan ? " scanning" : scan.tradableCount === 0 ? " blocked" : ""
            }`}
            aria-live="polite"
          >
            <Radio aria-hidden="true" size={12} />
            <strong>
              {scan
                ? `${scan.tradableCount}/${scan.scannedAssets} tradable`
                : "Scanning eligible markets"}
            </strong>
            <span>
              {scan
                ? `${scan.confirmedCount} depth-tested · ${scan.refreshAfterSeconds}s rolling refresh`
                : "bounded live sweep"}
            </span>
          </div>
          <a
            className="scanner-api-link"
            href="/api/opportunities"
            rel="noreferrer"
            target="_blank"
          >
            <Code2 aria-hidden="true" size={11} />
            JSON
          </a>
          <a
            className="scanner-api-link"
            href="/api/discovery"
            rel="noreferrer"
            target="_blank"
          >
            <ScanSearch aria-hidden="true" size={11} />
            Daily discovery
          </a>
        </div>
      </div>
      <div className="scanner-filter-row" aria-label="Opportunity filters">
        {(
          [
            ["all", `All ${results.length}`],
            ["tradable", `Tradable ${scan?.tradableCount ?? 0}`],
            ["watch", `Watch ${scan?.watchCount ?? 0}`],
            ["actionable", `Actionable ${scan?.actionableCount ?? 0}`],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-pressed={filter === value}
            className={filter === value ? "active" : ""}
            key={value}
            onClick={() => setFilter(value)}
            type="button"
          >
            {label}
          </button>
        ))}
        {scan ? (
          <span>
            batch {scan.rotation.batch}/{scan.rotation.batchCount} · full sweep{" "}
            {scan.rotation.fullSweepSeconds}s · $
            {scan.confirmationNotionalsUsd.join(" / $")}
          </span>
        ) : null}
      </div>

      <div className="scanner-markets" role="group" aria-label="Ranked markets">
        {visibleResults.map((result) => {
          const selected = result.asset === selectedAsset;
          const state =
            result.status === "upstream_error" && !scan
              ? "scanning"
              : result.classification;
          return (
            <button
              aria-label={marketAriaLabel(result)}
              aria-pressed={selected}
              className={`scanner-market ${state}${selected ? " selected" : ""}`}
              key={result.asset}
              onClick={() => onSelect(result.asset)}
              type="button"
            >
              <span className="scanner-market-topline">
                <span className="scanner-rank">
                  {result.rank > 0
                    ? `#${result.rank}`
                    : "··"}
                </span>
                <strong>{result.asset}</strong>
                <span className="scanner-market-state">
                  {stateLabel(result, scan)}
                </span>
              </span>
              <span className="scanner-market-bottomline">
                <strong>{formatEdge(result)}</strong>
                <small>
                  {!scan
                    ? `ELIGIBLE · ${result.sessionLabel}`
                    : result.tradable && result.bestSide
                    ? `${result.bestSide.toUpperCase()} · ${
                        result.confirmedNotionalUsd
                          ? `$${formatNotional(result.confirmedNotionalUsd)}`
                          : result.sessionLabel
                      }`
                    : `${formatStatus(result.status)} · ${result.sessionLabel}`}
                </small>
              </span>
            </button>
          );
        })}
        {visibleResults.length === 0 ? (
          <div className="scanner-empty">
            No markets currently match this filter.
          </div>
        ) : null}
      </div>
    </section>
  );
}

function stateLabel(
  result: OpportunityScanResult,
  scan: OpportunityScan | null,
) {
  if (!scan) return "SCANNING";
  if (result.actionable) return "EDGE";
  if (result.classification === "watch") return "WATCH";
  if (result.tradable) return "READY";
  return "BLOCKED";
}

function formatEdge(result: OpportunityScanResult) {
  if (!result.tradable || result.netEdgePct === null) return "—";
  return `${result.netEdgePct >= 0 ? "+" : ""}${result.netEdgePct.toFixed(2)}%`;
}

function formatStatus(status: OpportunityScanResult["status"]) {
  return status.replaceAll("_", " ");
}

function marketAriaLabel(result: OpportunityScanResult) {
  const rank = result.rank > 0 ? `rank ${result.rank}` : "scanning";
  const edge =
    result.netEdgePct === null
      ? ""
      : `, ${result.netEdgePct.toFixed(2)} percent net ${result.bestSide ?? ""} edge`;
  return `${result.asset}, ${rank}, ${result.classification}${edge}`;
}

function formatNotional(value: number) {
  return value >= 1_000 ? `${value / 1_000}K` : value.toString();
}
