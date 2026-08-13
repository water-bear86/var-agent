import type { MarketAsset } from "./assets";
import type { LiveOpportunity, RwaPoint, RwaSignalPacket } from "./types";

export const PREMIUM_THRESHOLD_PCT = 2;
export const EXECUTION_COST_BUFFER_PCT = 0.15;
export const ORACLE_STALE_SECONDS = 120;

type LiveDetectionInput = {
  asset: MarketAsset;
  observedAt: string;
  tokenAddress: string;
  bidUsd: number;
  askUsd: number;
  fairValueUsd: number;
  oracleAgeSeconds: number;
  uiMultiplier: number;
  quoteSizeTokens: number;
  bidRouting: string;
  askRouting: string;
  bidRequestId: string;
  askRequestId: string;
  oracleAddress: string;
  oracleName: string;
  oracleUpdatedAt: string;
  oracleChainId: number;
};

export function detectLiveOpportunity(
  input: LiveDetectionInput,
): LiveOpportunity | null {
  const sellPremium = ((input.bidUsd / input.fairValueUsd) - 1) * 100;
  const buyPremium = ((input.askUsd / input.fairValueUsd) - 1) * 100;
  const sellNetEdge = sellPremium - EXECUTION_COST_BUFFER_PCT;
  const buyNetEdge = Math.abs(buyPremium) - EXECUTION_COST_BUFFER_PCT;
  const sellEdge =
    sellNetEdge >= PREMIUM_THRESHOLD_PCT ? sellNetEdge : 0;
  const buyEdge =
    buyPremium < 0 && buyNetEdge >= PREMIUM_THRESHOLD_PCT ? buyNetEdge : 0;

  if (sellEdge === 0 && buyEdge === 0) return null;

  const direction = sellEdge >= buyEdge ? "sell_token" : "buy_token";
  const executablePrice = direction === "sell_token" ? input.bidUsd : input.askUsd;
  const premium = direction === "sell_token" ? sellPremium : buyPremium;
  const routing = direction === "sell_token" ? input.bidRouting : input.askRouting;
  const requestId =
    direction === "sell_token" ? input.bidRequestId : input.askRequestId;

  return {
    signal_id: `live_${input.asset.toLowerCase()}_${Date.parse(input.observedAt)}`,
    chain_id: 4663,
    asset: input.asset,
    token_address: input.tokenAddress,
    trigger: "premium_dislocation",
    direction,
    executable_price_usd: roundTwo(executablePrice),
    fair_value_usd: roundTwo(input.fairValueUsd),
    premium_pct: roundTwo(premium),
    gross_edge_pct: roundTwo(Math.abs(premium)),
    estimated_costs_pct: EXECUTION_COST_BUFFER_PCT,
    net_edge_pct: roundTwo(Math.max(sellEdge, buyEdge)),
    oracle_age_seconds: input.oracleAgeSeconds,
    ui_multiplier: input.uiMultiplier,
    quote_size_tokens: input.quoteSizeTokens,
    confidence: Math.min(
      99,
      Math.round(70 + Math.max(sellEdge, buyEdge) * 5),
    ),
    observed_at: input.observedAt,
    source: "live_uniswap_chainlink",
    evidence: {
      network: "robinhood-chain",
      venue: "Uniswap",
      venue_routing: routing,
      quote_request_id: requestId,
      oracle: input.oracleName,
      oracle_contract: input.oracleAddress,
      oracle_updated_at: input.oracleUpdatedAt,
      oracle_chain_id: input.oracleChainId,
      token_contract: input.tokenAddress,
    },
  };
}

type DetectionOptions = {
  asset: string;
  tokenAddress: string;
  observedAt: string;
};

export function detectRwaAnomaly(
  points: RwaPoint[],
  options: DetectionOptions,
): RwaSignalPacket | null {
  const current = points.at(-1);
  if (!current) return null;

  const trigger = determineTrigger(current);
  if (!trigger) return null;

  const severity =
    Math.abs(current.premiumPct) * 8 +
    Math.min(current.oracleAgeSeconds / 5, 20) +
    (current.oraclePaused ? 22 : 0) +
    (current.corporateActionPending ? 12 : 0);

  return {
    signal_id: `rwa_${options.asset.toLowerCase()}_${current.second}`,
    chain_id: 4663,
    asset: options.asset,
    token_address: options.tokenAddress,
    trigger,
    token_price_usd: roundTwo(current.tokenPrice),
    fair_value_usd: roundTwo(current.fairValue),
    premium_pct: roundTwo(current.premiumPct),
    oracle_age_seconds: current.oracleAgeSeconds,
    ui_multiplier: current.uiMultiplier,
    corporate_action_pending: Boolean(current.corporateActionPending),
    confidence: Math.min(99, Math.round(55 + severity)),
    observed_at: options.observedAt,
    source: "robinhood_replay",
    evidence: {
      network: "robinhood-chain",
      explorer: `https://robinhoodchain.blockscout.com/token/${options.tokenAddress}`,
      token_contract: options.tokenAddress,
      kind: "canonical_stock_token",
    },
  };
}

function determineTrigger(point: RwaPoint): RwaSignalPacket["trigger"] | null {
  if (point.oraclePaused) return "oracle_paused";
  if (point.oracleAgeSeconds > ORACLE_STALE_SECONDS) return "oracle_stale";
  if (point.corporateActionPending) return "multiplier_change";
  if (Math.abs(point.premiumPct) >= PREMIUM_THRESHOLD_PCT) {
    return "premium_dislocation";
  }
  return null;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}
