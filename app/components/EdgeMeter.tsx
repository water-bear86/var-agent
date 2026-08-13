"use client";

import type { CSSProperties } from "react";
import { Radio } from "lucide-react";
import { EXECUTION_COST_BUFFER_PCT } from "../../lib/signals";
import type { MarketSnapshot } from "../../lib/types";

const signalThresholdPct = 2;
const meterMin = -2;
const meterMax = 4;

export type MarketDecision = {
  action: string;
  bestSide: "buy" | "sell" | null;
  bestEdgePct: number | null;
  buyEdgePct: number | null;
  sellEdgePct: number | null;
  explanation: string;
  actionable: boolean;
};

export function deriveMarketDecision(
  market: MarketSnapshot | null,
): MarketDecision {
  if (!market) {
    return {
      action: "CONNECTING",
      bestSide: null,
      bestEdgePct: null,
      buyEdgePct: null,
      sellEdgePct: null,
      explanation: "Waiting for executable quotes and independent fair value.",
      actionable: false,
    };
  }

  const fair = market.oracle.normalizedFairValueUsd;
  const bid = market.venue.bidUsd;
  const ask = market.venue.askUsd;
  if (fair === null || bid === null || ask === null) {
    return {
      action: "SIGNAL BLOCKED",
      bestSide: null,
      bestEdgePct: null,
      buyEdgePct: null,
      sellEdgePct: null,
      explanation: market.message,
      actionable: false,
    };
  }

  const sellEdgePct = ((bid / fair) - 1) * 100;
  const buyEdgePct = (1 - (ask / fair)) * 100;
  const bestSide = sellEdgePct >= buyEdgePct ? "sell" : "buy";
  const bestEdgePct =
    Math.max(sellEdgePct, buyEdgePct) - EXECUTION_COST_BUFFER_PCT;

  if (market.opportunity) {
    const action =
      market.opportunity.direction === "sell_token"
        ? `SELL ${market.asset} TOKEN`
        : `BUY ${market.asset} TOKEN`;
    return {
      action,
      bestSide,
      bestEdgePct,
      buyEdgePct,
      sellEdgePct,
      explanation: `${formatSigned(bestEdgePct)} net ${bestSide}-side edge clears the ${signalThresholdPct.toFixed(2)}% trigger after the ${EXECUTION_COST_BUFFER_PCT.toFixed(2)}% execution buffer.`,
      actionable: true,
    };
  }

  if (market.status !== "ready") {
    return {
      action: "SIGNAL BLOCKED",
      bestSide,
      bestEdgePct,
      buyEdgePct,
      sellEdgePct,
      explanation: market.message,
      actionable: false,
    };
  }

  return {
    action: "NO EXECUTABLE EDGE",
    bestSide,
    bestEdgePct,
    buyEdgePct,
    sellEdgePct,
    explanation: `Best current route is ${formatSigned(bestEdgePct)} net on the ${bestSide} side after the execution buffer; the alert trigger is +${signalThresholdPct.toFixed(2)}%.`,
    actionable: false,
  };
}

export function EdgeMeter({ market }: { market: MarketSnapshot | null }) {
  const decision = deriveMarketDecision(market);
  const markerPosition = edgePosition(decision.bestEdgePct);
  const thresholdPosition = edgePosition(signalThresholdPct);
  const thresholdGapPct =
    decision.bestEdgePct === null
      ? null
      : Math.max(0, signalThresholdPct - decision.bestEdgePct);
  const state = decision.actionable
    ? "actionable"
    : decision.action === "SIGNAL BLOCKED"
      ? "blocked"
      : decision.action === "CONNECTING"
        ? "connecting"
        : "watching";
  const meterValue = Math.min(
    meterMax,
    Math.max(meterMin, decision.bestEdgePct ?? meterMin),
  );

  return (
    <section className="edge-meter" aria-labelledby="edge-heading">
      <div className="edge-heading-row">
        <div>
          <span className="edge-eyeline">CURRENT DECISION</span>
          <h2 id="edge-heading">{decision.action}</h2>
          <p>{decision.explanation}</p>
        </div>
        <span className={`decision-state ${state}`}>
          <Radio size={13} /> {state.toUpperCase()}
        </span>
      </div>

      <div className="decision-kpis" aria-label="Primary signal measures">
        <div className="edge-best">
          <span>Best net edge</span>
          <strong>{formatEdge(decision.bestEdgePct)}</strong>
          <small>
            {decision.bestSide
              ? `${decision.bestSide} side · ${EXECUTION_COST_BUFFER_PCT.toFixed(2)}% buffer`
              : "awaiting quote"}
          </small>
        </div>
        <div>
          <span>Distance to alert</span>
          <strong>{formatGap(thresholdGapPct)}</strong>
          <small>+{signalThresholdPct.toFixed(2)}% trigger</small>
        </div>
        <div>
          <span>Best side</span>
          <strong>{decision.bestSide?.toUpperCase() ?? "—"}</strong>
          <small>current executable route</small>
        </div>
        <div>
          <span>Oracle freshness</span>
          <strong>
            {market?.oracle.ageSeconds === null ||
            market?.oracle.ageSeconds === undefined
              ? "—"
              : `${market.oracle.ageSeconds}s`}
          </strong>
          <small>{market ? `${market.oracle.maxAgeSeconds}s maximum` : "awaiting source"}</small>
        </div>
      </div>

      <div className="edge-scale-wrap">
        <div
          className="edge-scale"
          role="meter"
          aria-label="Best executable edge against alert threshold"
          aria-valuemin={meterMin}
          aria-valuemax={meterMax}
          aria-valuenow={meterValue}
          style={
            {
              "--edge-position": `${markerPosition}%`,
              "--threshold-position": `${thresholdPosition}%`,
            } as CSSProperties
          }
        >
          <span className="edge-safe-zone" aria-hidden="true" />
          <span className="edge-threshold" aria-hidden="true" />
          {decision.bestEdgePct !== null ? (
            <span className="edge-marker" aria-hidden="true" />
          ) : null}
        </div>
        <div className="edge-scale-labels" aria-hidden="true">
          <span>below fair</span>
          <span>0%</span>
          <span>+2% alert</span>
          <span>+4%</span>
        </div>
      </div>

      <div className="edge-market-strip">
        <div>
          <span>Sell at bid</span>
          <strong>{formatUsd(market?.venue.bidUsd)}</strong>
          <small>{formatEdge(decision.sellEdgePct)} vs fair</small>
        </div>
        <div>
          <span>Normalized fair</span>
          <strong>{formatUsd(market?.oracle.normalizedFairValueUsd)}</strong>
          <small>independent reference</small>
        </div>
        <div>
          <span>Buy at ask</span>
          <strong>{formatUsd(market?.venue.askUsd)}</strong>
          <small>{formatEdge(decision.buyEdgePct)} vs fair</small>
        </div>
        <div>
          <span>Quote size</span>
          <strong>
            {market
              ? `${formatQuoteSize(market.quoteSizeTokens)} ${market.asset}`
              : "—"}
          </strong>
          <small>executable amount</small>
        </div>
      </div>
    </section>
  );
}

function edgePosition(value: number | null) {
  if (value === null) return 0;
  const clamped = Math.min(meterMax, Math.max(meterMin, value));
  return ((clamped - meterMin) / (meterMax - meterMin)) * 100;
}

function formatEdge(value: number | null) {
  return value === null ? "—" : formatSigned(value);
}

function formatGap(value: number | null) {
  if (value === null) return "—";
  return value === 0 ? "CLEARED" : `${value.toFixed(2)} pts`;
}

function formatSigned(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatUsd(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `$${value.toFixed(2)}`;
}

function formatQuoteSize(value: number) {
  return value >= 1
    ? value.toLocaleString(undefined, { maximumFractionDigits: 3 })
    : value.toLocaleString(undefined, { maximumFractionDigits: 6 });
}
