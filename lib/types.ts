import type { MarketAsset, OracleNetwork } from "./assets";

export type RwaPoint = {
  second: number;
  label: string;
  tokenPrice: number;
  fairValue: number;
  premiumPct: number;
  oracleAgeSeconds: number;
  uiMultiplier: number;
  oraclePaused?: boolean;
  corporateActionPending?: boolean;
};

export type SignalKind =
  | "premium_dislocation"
  | "oracle_stale"
  | "oracle_paused"
  | "multiplier_change";

export type RwaSignalPacket = {
  signal_id: string;
  chain_id: 4663;
  asset: string;
  token_address: string;
  trigger: SignalKind;
  token_price_usd: number;
  fair_value_usd: number;
  premium_pct: number;
  oracle_age_seconds: number;
  ui_multiplier: number;
  corporate_action_pending: boolean;
  confidence: number;
  observed_at: string;
  source: "robinhood_replay";
  evidence: {
    network: "robinhood-chain";
    explorer: string;
    token_contract: string;
    kind: "canonical_stock_token";
  };
};

export type EvidenceRow = {
  time: string;
  signal: string;
  tone: "danger" | "warning" | "info";
  asset: string;
  premium: string;
  oracleAge: string;
  confidence: number;
  contract: string;
};

export type RobinhoodAsset = {
  symbol: string;
  name: string;
  address: string;
  priceUsd: number | null;
  holders: number | null;
};

export type FeedStatus = {
  connected: boolean;
  source: "robinhood-mainnet" | "replay";
  chainId: 4663;
  blockNumber: number | null;
  latencyMs: number | null;
  checkedAt: string;
  assets: RobinhoodAsset[];
  message: string;
};

export type MarketStatus =
  | "ready"
  | "configuration_error"
  | "no_quote"
  | "stale_oracle"
  | "sequencer_unavailable"
  | "paused"
  | "corporate_action_pending"
  | "upstream_error";

export type LiveOpportunity = {
  signal_id: string;
  chain_id: 4663;
  asset: MarketAsset;
  token_address: string;
  trigger: "premium_dislocation";
  direction: "buy_token" | "sell_token";
  executable_price_usd: number;
  fair_value_usd: number;
  premium_pct: number;
  gross_edge_pct: number;
  estimated_costs_pct: number;
  net_edge_pct: number;
  oracle_age_seconds: number;
  ui_multiplier: number;
  quote_size_tokens: number;
  confidence: number;
  observed_at: string;
  source: "live_uniswap_chainlink";
  evidence: {
    network: "robinhood-chain";
    venue: "Uniswap";
    venue_routing: string;
    quote_request_id: string;
    oracle: string;
    oracle_contract: string;
    oracle_updated_at: string;
    oracle_chain_id: number;
    token_contract: string;
  };
};

export type MarketSnapshot = {
  status: MarketStatus;
  observedAt: string;
  message: string;
  asset: MarketAsset;
  assetClass: "crypto" | "equity";
  sessionLabel: "24/7" | "24/5";
  tokenAddress: string;
  quoteAsset: "USDG";
  quoteAssetAddress: string;
  quoteSizeTokens: number;
  chain: {
    chainId: 4663;
    blockNumber: number | null;
  };
  venue: {
    name: "Uniswap";
    executable: boolean;
    bidUsd: number | null;
    askUsd: number | null;
    midpointUsd: number | null;
    spreadPct: number | null;
    bidRouting: string | null;
    askRouting: string | null;
    bidRequestId: string | null;
    askRequestId: string | null;
  };
  oracle: {
    name: string;
    chainId: number;
    network: OracleNetwork;
    networkName: string;
    sequencerRequired: boolean;
    address: string;
    priceUsd: number | null;
    normalizedFairValueUsd: number | null;
    updatedAt: string | null;
    ageSeconds: number | null;
    maxAgeSeconds: number;
    stale: boolean;
    sequencerUp: boolean | null;
    sequencerGracePeriodPassed: boolean;
    sequencerStartedAt: string | null;
  };
  tokenState: {
    uiMultiplier: number | null;
    newUIMultiplier: number | null;
    effectiveAt: string | null;
    oraclePaused: boolean | null;
    tokenPaused: boolean | null;
    corporateActionPending: boolean;
  };
  opportunity: LiveOpportunity | null;
};

export type OpportunityScanResult = {
  rank: number;
  asset: MarketAsset;
  assetClass: "crypto" | "equity";
  sessionLabel: "24/7" | "24/5";
  status: MarketStatus;
  tradable: boolean;
  actionable: boolean;
  classification: "actionable" | "watch" | "ready" | "blocked";
  bestSide: "buy" | "sell" | null;
  bestEdgePct: number | null;
  estimatedCostsPct: number | null;
  netEdgePct: number | null;
  distanceToAlertPct: number | null;
  bidUsd: number | null;
  askUsd: number | null;
  fairValueUsd: number | null;
  spreadPct: number | null;
  quoteSizeTokens: number;
  oracleAgeSeconds: number | null;
  confirmationStatus: "broad" | "confirmed" | "failed";
  confirmedNotionalUsd: number | null;
  quoteBands: OpportunityQuoteBand[];
  observedAt: string;
  message: string;
};

export type OpportunityQuoteBand = {
  notionalUsd: number;
  quoteSizeTokens: number;
  status: "confirmed" | "no_quote";
  bestSide: "buy" | "sell" | null;
  bestEdgePct: number | null;
  estimatedCostsPct: number | null;
  netEdgePct: number | null;
  bidUsd: number | null;
  askUsd: number | null;
  spreadPct: number | null;
};

export type OpportunityScan = {
  observedAt: string;
  scanDurationMs: number;
  scannedAssets: number;
  tradableCount: number;
  actionableCount: number;
  watchCount: number;
  confirmedCount: number;
  primaryAsset: MarketAsset;
  refreshAfterSeconds: number;
  confirmationNotionalsUsd: number[];
  rotation: {
    batch: number;
    batchCount: number;
    scannedThisTick: MarketAsset[];
    fullSweepSeconds: number;
    maxResultAgeSeconds: number;
  };
  scope: "registered_markets_with_executable_route_and_independent_reference";
  results: OpportunityScanResult[];
};

export type DiscoveryCandidate = {
  symbol: string;
  name: string;
  tokenAddress: string;
  oracleAddress: string;
  oracleNetwork: OracleNetwork;
  oracleChainId: number;
  oracleName: string;
  marketHours: string | null;
  heartbeatSeconds: number | null;
  registered: boolean;
  tokenContractVerified: boolean;
  oracleContractVerified: boolean;
  oracleRoundVerified: boolean;
  readyForReview: boolean;
  reason: string;
};

export type DiscoveryReport = {
  checkedAt: string;
  nextRefreshAt: string;
  source: "robinhood_registry_x_chainlink_feed_directory";
  registeredMatches: number;
  newCandidates: number;
  rejectedCandidates: number;
  candidates: DiscoveryCandidate[];
  warnings: string[];
};
