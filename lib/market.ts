import {
  DEFAULT_MARKET_ASSET,
  MARKET_ASSETS,
  USDG_TOKEN_ADDRESS,
  type MarketAsset,
  type MarketAssetConfig,
  type OracleNetwork,
} from "./assets";
import { detectLiveOpportunity } from "./signals";
import type { MarketSnapshot, MarketStatus } from "./types";

const ROBINHOOD_CHAIN_ID = 4663 as const;
const USDG_DECIMALS = 6;
const DEFAULT_ROBINHOOD_RPC = "https://rpc.mainnet.chain.robinhood.com";
const UNISWAP_QUOTE_URL = "https://trade-api.gateway.uniswap.org/v1/quote";
const DEFAULT_SWAPPER = "0x0000000000000000000000000000000000000001";
const SEQUENCER_GRACE_PERIOD_SECONDS = 3_600;

export const ORACLE_NETWORKS: Record<
  OracleNetwork,
  {
    chainId: number;
    name: string;
    defaultRpcUrl: string;
    envName:
      | "ARBITRUM_RPC_URL"
      | "ETHEREUM_RPC_URL"
      | "OPTIMISM_RPC_URL"
      | "BNB_RPC_URL";
    sequencerAddress: string | null;
  }
> = {
  arbitrum: {
    chainId: 42161,
    name: "Arbitrum",
    defaultRpcUrl: "https://arb1.arbitrum.io/rpc",
    envName: "ARBITRUM_RPC_URL",
    sequencerAddress: "0xFdB631F5EE196F0ed6FAa767959853A9F217697D",
  },
  ethereum: {
    chainId: 1,
    name: "Ethereum",
    defaultRpcUrl: "https://ethereum-rpc.publicnode.com",
    envName: "ETHEREUM_RPC_URL",
    sequencerAddress: null,
  },
  optimism: {
    chainId: 10,
    name: "Optimism",
    defaultRpcUrl: "https://mainnet.optimism.io",
    envName: "OPTIMISM_RPC_URL",
    sequencerAddress: "0x371EAD81c9102C9BF4874A9075FFFf170F2Ee389",
  },
  bnb: {
    chainId: 56,
    name: "BNB Chain",
    defaultRpcUrl: "https://bsc-dataseed.bnbchain.org",
    envName: "BNB_RPC_URL",
    sequencerAddress: null,
  },
};

const SELECTORS = {
  uiMultiplier: "0xa60bf13d",
  newUIMultiplier: "0xdc767007",
  effectiveAt: "0x97a4064f",
  oraclePaused: "0x7706ba52",
  paused: "0x5c975abb",
  latestRoundData: "0xfeaf968c",
  decimals: "0x313ce567",
} as const;

type TokenState = MarketSnapshot["tokenState"];
type OracleState = MarketSnapshot["oracle"];

type VenueQuote = {
  unitPriceUsd: number;
  routing: string;
  requestId: string;
};

class MarketConfigurationError extends Error {}
class QuoteAuthenticationError extends Error {}

export async function getLiveMarketSnapshot(
  asset: MarketAsset = DEFAULT_MARKET_ASSET,
  quoteSizeTokens: number = MARKET_ASSETS[asset].quoteSizeTokens,
): Promise<MarketSnapshot> {
  const config = MARKET_ASSETS[asset];
  const observedAt = new Date().toISOString();
  const nowSeconds = Math.floor(Date.parse(observedAt) / 1_000);
  const oracleMaxAgeSeconds = readPositiveInteger(
    process.env.CHAINLINK_MAX_AGE_SECONDS,
    config.oracleMaxAgeSeconds,
  );

  const [tokenResult, oracleResult, venueResult] = await Promise.allSettled([
    getAssetState(config, nowSeconds),
    getOracleState(config, nowSeconds, oracleMaxAgeSeconds),
    getVenueState(config, quoteSizeTokens),
  ]);

  const tokenState =
    tokenResult.status === "fulfilled" ? tokenResult.value.state : emptyTokenState();
  const blockNumber =
    tokenResult.status === "fulfilled" ? tokenResult.value.blockNumber : null;
  const oracle =
    oracleResult.status === "fulfilled"
      ? {
          ...oracleResult.value,
          normalizedFairValueUsd:
            tokenState.uiMultiplier === null
              ? null
              : oracleResult.value.priceUsd! * tokenState.uiMultiplier,
        }
      : emptyOracleState(config, oracleMaxAgeSeconds);
  const venue =
    venueResult.status === "fulfilled" ? venueResult.value : emptyVenueState();

  const status = determineStatus(tokenResult, oracleResult, venueResult, tokenState, oracle);
  const message = statusMessage(status, venueResult);

  const opportunity =
    status === "ready" &&
    venue.bidUsd !== null &&
    venue.askUsd !== null &&
    venue.bidRouting &&
    venue.askRouting &&
    venue.bidRequestId &&
    venue.askRequestId &&
    oracle.normalizedFairValueUsd !== null &&
    oracle.ageSeconds !== null &&
    oracle.updatedAt &&
    tokenState.uiMultiplier !== null
      ? detectLiveOpportunity({
          asset,
          observedAt,
          tokenAddress: config.tokenAddress,
          bidUsd: venue.bidUsd,
          askUsd: venue.askUsd,
          fairValueUsd: oracle.normalizedFairValueUsd,
          oracleAgeSeconds: oracle.ageSeconds,
          uiMultiplier: tokenState.uiMultiplier,
          quoteSizeTokens,
          bidRouting: venue.bidRouting,
          askRouting: venue.askRouting,
          bidRequestId: venue.bidRequestId,
          askRequestId: venue.askRequestId,
          oracleAddress: config.oracleAddress,
          oracleName: config.oracleName,
          oracleUpdatedAt: oracle.updatedAt,
          oracleChainId: oracle.chainId,
        })
      : null;

  return {
    status,
    observedAt,
    message,
    asset,
    assetClass: config.assetClass,
    sessionLabel: config.sessionLabel,
    tokenAddress: config.tokenAddress,
    quoteAsset: "USDG",
    quoteAssetAddress: USDG_TOKEN_ADDRESS,
    quoteSizeTokens,
    chain: { chainId: ROBINHOOD_CHAIN_ID, blockNumber },
    venue,
    oracle,
    tokenState,
    opportunity,
  };
}

export function getExecutableVenueState(
  asset: MarketAsset,
  quoteSizeTokens: number,
): Promise<MarketSnapshot["venue"]> {
  if (!Number.isFinite(quoteSizeTokens) || quoteSizeTokens <= 0) {
    throw new Error("Quote size must be a positive number");
  }
  return getVenueState(MARKET_ASSETS[asset], quoteSizeTokens);
}

async function getAssetState(config: MarketAssetConfig, nowSeconds: number) {
  if (config.assetClass === "equity") {
    return getTokenState(config.tokenAddress, nowSeconds);
  }

  const rpcUrl = process.env.ROBINHOOD_RPC_URL ?? DEFAULT_ROBINHOOD_RPC;
  const blockHex = await rpc<string>(rpcUrl, "eth_blockNumber", []);
  return {
    blockNumber: Number.parseInt(blockHex, 16),
    state: {
      uiMultiplier: 1,
      newUIMultiplier: 1,
      effectiveAt: null,
      oraclePaused: false,
      tokenPaused: false,
      corporateActionPending: false,
    } satisfies TokenState,
  };
}

async function getTokenState(tokenAddress: string, nowSeconds: number) {
  const rpcUrl = process.env.ROBINHOOD_RPC_URL ?? DEFAULT_ROBINHOOD_RPC;
  const [blockHex, uiHex, newUiHex, effectiveHex, oraclePausedHex, pausedHex] =
    await Promise.all([
      rpc<string>(rpcUrl, "eth_blockNumber", []),
      ethCall(rpcUrl, tokenAddress, SELECTORS.uiMultiplier),
      ethCall(rpcUrl, tokenAddress, SELECTORS.newUIMultiplier),
      ethCall(rpcUrl, tokenAddress, SELECTORS.effectiveAt),
      ethCall(rpcUrl, tokenAddress, SELECTORS.oraclePaused),
      ethCall(rpcUrl, tokenAddress, SELECTORS.paused),
    ]);

  const uiMultiplierRaw = decodeUint(uiHex);
  const newUIMultiplierRaw = decodeUint(newUiHex);
  const effectiveAtRaw = decodeUint(effectiveHex);
  const effectiveAtSeconds = Number(effectiveAtRaw);
  const uiMultiplier = scaledNumber(uiMultiplierRaw, 18);
  const newUIMultiplier = scaledNumber(newUIMultiplierRaw, 18);

  return {
    blockNumber: Number.parseInt(blockHex, 16),
    state: {
      uiMultiplier,
      newUIMultiplier,
      effectiveAt:
        effectiveAtSeconds > 0
          ? new Date(effectiveAtSeconds * 1_000).toISOString()
          : null,
      oraclePaused: decodeUint(oraclePausedHex) !== BigInt(0),
      tokenPaused: decodeUint(pausedHex) !== BigInt(0),
      corporateActionPending:
        effectiveAtSeconds > nowSeconds && newUIMultiplierRaw !== uiMultiplierRaw,
    } satisfies TokenState,
  };
}

async function getOracleState(
  config: MarketAssetConfig,
  nowSeconds: number,
  maxAgeSeconds: number,
): Promise<OracleState> {
  const network = ORACLE_NETWORKS[config.oracleNetwork];
  const rpcUrl = process.env[network.envName] ?? network.defaultRpcUrl;
  const [roundHex, decimalsHex, sequencerHex] = await Promise.all([
    ethCall(rpcUrl, config.oracleAddress, SELECTORS.latestRoundData),
    ethCall(rpcUrl, config.oracleAddress, SELECTORS.decimals),
    network.sequencerAddress
      ? ethCall(rpcUrl, network.sequencerAddress, SELECTORS.latestRoundData)
      : Promise.resolve(null),
  ]);
  const words = splitWords(roundHex);
  if (words.length < 5) throw new Error("Chainlink returned malformed round data");

  const answer = decodeSignedWord(words[1]);
  const updatedAtSeconds = Number(BigInt(`0x${words[3]}`));
  const decimals = Number(decodeUint(decimalsHex));
  const priceUsd = scaledNumber(answer, decimals);
  if (priceUsd <= 0 || updatedAtSeconds <= 0) {
    throw new Error("Chainlink returned an invalid price round");
  }

  const ageSeconds = Math.max(0, nowSeconds - updatedAtSeconds);
  const sequencerWords = sequencerHex ? splitWords(sequencerHex) : [];
  if (network.sequencerAddress && sequencerWords.length < 5) {
    throw new Error("Chainlink returned malformed sequencer data");
  }
  const sequencerStartedAtSeconds = network.sequencerAddress
    ? Number(BigInt(`0x${sequencerWords[2]}`))
    : 0;
  const sequencerUp = network.sequencerAddress
    ? decodeSignedWord(sequencerWords[1]) === BigInt(0)
    : true;
  const sequencerGracePeriodPassed = network.sequencerAddress
    ? sequencerUp &&
      sequencerStartedAtSeconds > 0 &&
      nowSeconds - sequencerStartedAtSeconds > SEQUENCER_GRACE_PERIOD_SECONDS
    : true;
  return {
    name: config.oracleName,
    chainId: network.chainId,
    network: config.oracleNetwork,
    networkName: network.name,
    sequencerRequired: network.sequencerAddress !== null,
    address: config.oracleAddress,
    priceUsd,
    normalizedFairValueUsd: null,
    updatedAt: new Date(updatedAtSeconds * 1_000).toISOString(),
    ageSeconds,
    maxAgeSeconds,
    stale: ageSeconds > maxAgeSeconds,
    sequencerUp,
    sequencerGracePeriodPassed,
    sequencerStartedAt:
      sequencerStartedAtSeconds > 0
        ? new Date(sequencerStartedAtSeconds * 1_000).toISOString()
        : null,
  };
}

async function getVenueState(
  config: MarketAssetConfig,
  quoteSizeTokens: number,
): Promise<MarketSnapshot["venue"]> {
  const apiKey = process.env.UNISWAP_API_KEY?.trim();
  if (!apiKey) throw new MarketConfigurationError("UNISWAP_API_KEY is empty");
  const quoteSizeAtoms = tokenAmountToAtoms(
    quoteSizeTokens,
    config.tokenDecimals,
  );

  const [bid, ask] = await Promise.all([
    fetchUniswapQuote(
      apiKey,
      "EXACT_INPUT",
      config.tokenAddress,
      USDG_TOKEN_ADDRESS,
      quoteSizeAtoms,
      quoteSizeTokens,
    ),
    fetchUniswapQuote(
      apiKey,
      "EXACT_OUTPUT",
      USDG_TOKEN_ADDRESS,
      config.tokenAddress,
      quoteSizeAtoms,
      quoteSizeTokens,
    ),
  ]);
  const midpointUsd = (bid.unitPriceUsd + ask.unitPriceUsd) / 2;

  return {
    name: "Uniswap",
    executable: true,
    bidUsd: bid.unitPriceUsd,
    askUsd: ask.unitPriceUsd,
    midpointUsd,
    spreadPct: ((ask.unitPriceUsd - bid.unitPriceUsd) / midpointUsd) * 100,
    bidRouting: bid.routing,
    askRouting: ask.routing,
    bidRequestId: bid.requestId,
    askRequestId: ask.requestId,
  };
}

async function fetchUniswapQuote(
  apiKey: string,
  type: "EXACT_INPUT" | "EXACT_OUTPUT",
  tokenIn: string,
  tokenOut: string,
  amount: string,
  quoteSizeTokens: number,
): Promise<VenueQuote> {
  const response = await fetch(UNISWAP_QUOTE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "x-universal-router-version": "2.1.1",
    },
    body: JSON.stringify({
      type,
      amount,
      tokenInChainId: ROBINHOOD_CHAIN_ID,
      tokenOutChainId: ROBINHOOD_CHAIN_ID,
      tokenIn,
      tokenOut,
      swapper: process.env.UNISWAP_QUOTE_SWAPPER ?? DEFAULT_SWAPPER,
      routingPreference: "BEST_PRICE",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });

  if (response.status === 401 || response.status === 403) {
    throw new QuoteAuthenticationError("Uniswap rejected the API key");
  }
  if (!response.ok) throw new Error(`Uniswap quote returned ${response.status}`);

  const payload = (await response.json()) as {
    routing?: string;
    requestId?: string;
    quote?: {
      routing?: string;
      input?: { amount?: string };
      output?: { amount?: string };
    };
  };
  const inputAmount = payload.quote?.input?.amount;
  const outputAmount = payload.quote?.output?.amount;
  const routing = payload.routing ?? payload.quote?.routing;
  if (!inputAmount || !outputAmount || !routing || !payload.requestId) {
    throw new Error("Uniswap quote response was incomplete");
  }

  const usdAtoms = type === "EXACT_INPUT" ? outputAmount : inputAmount;
  const unitPriceUsd =
    scaledNumber(BigInt(usdAtoms), USDG_DECIMALS) / quoteSizeTokens;
  if (!Number.isFinite(unitPriceUsd) || unitPriceUsd <= 0) {
    throw new Error("Uniswap quote returned an invalid amount");
  }

  return { unitPriceUsd, routing, requestId: payload.requestId };
}

function determineStatus(
  tokenResult: PromiseSettledResult<Awaited<ReturnType<typeof getAssetState>>>,
  oracleResult: PromiseSettledResult<OracleState>,
  venueResult: PromiseSettledResult<MarketSnapshot["venue"]>,
  tokenState: TokenState,
  oracle: OracleState,
): MarketStatus {
  if (tokenResult.status === "rejected" || oracleResult.status === "rejected") {
    return "upstream_error";
  }
  if (tokenState.oraclePaused || tokenState.tokenPaused) return "paused";
  if (tokenState.corporateActionPending) return "corporate_action_pending";
  if (!oracle.sequencerUp || !oracle.sequencerGracePeriodPassed) {
    return "sequencer_unavailable";
  }
  if (oracle.stale) return "stale_oracle";
  if (venueResult.status === "rejected") {
    if (
      venueResult.reason instanceof MarketConfigurationError ||
      venueResult.reason instanceof QuoteAuthenticationError
    ) {
      return "configuration_error";
    }
    return "no_quote";
  }
  return "ready";
}

function statusMessage(
  status: MarketStatus,
  venueResult: PromiseSettledResult<MarketSnapshot["venue"]>,
) {
  switch (status) {
    case "ready":
      return "Executable Uniswap bid and ask verified against a fresh Chainlink fair value.";
    case "configuration_error":
      return venueResult.status === "rejected" && venueResult.reason instanceof QuoteAuthenticationError
        ? "Uniswap rejected the configured API key. No live signal emitted."
        : "Uniswap API key is missing or empty. No live signal emitted.";
    case "no_quote":
      return "Uniswap did not return both executable quote sides. No live signal emitted.";
    case "stale_oracle":
      return "Chainlink fair value is stale. No live signal emitted.";
    case "sequencer_unavailable":
      return "The reference-chain sequencer is down or inside its recovery grace period. No live signal emitted.";
    case "paused":
      return "The token or its oracle is paused. No live signal emitted.";
    case "corporate_action_pending":
      return "A UI multiplier change is pending. No live signal emitted.";
    default:
      return "A required market source is unavailable. No live signal emitted.";
  }
}

function emptyVenueState(): MarketSnapshot["venue"] {
  return {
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
  };
}

function emptyOracleState(
  config: MarketAssetConfig,
  maxAgeSeconds: number,
): OracleState {
  const network = ORACLE_NETWORKS[config.oracleNetwork];
  return {
    name: config.oracleName,
    chainId: network.chainId,
    network: config.oracleNetwork,
    networkName: network.name,
    sequencerRequired: network.sequencerAddress !== null,
    address: config.oracleAddress,
    priceUsd: null,
    normalizedFairValueUsd: null,
    updatedAt: null,
    ageSeconds: null,
    maxAgeSeconds,
    stale: true,
    sequencerUp: null,
    sequencerGracePeriodPassed: false,
    sequencerStartedAt: null,
  };
}

function emptyTokenState(): TokenState {
  return {
    uiMultiplier: null,
    newUIMultiplier: null,
    effectiveAt: null,
    oraclePaused: null,
    tokenPaused: null,
    corporateActionPending: false,
  };
}

async function ethCall(rpcUrl: string, to: string, data: string) {
  return rpc<string>(rpcUrl, "eth_call", [{ to, data }, "latest"]);
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`RPC returned ${response.status}`);

  const payload = (await response.json()) as {
    result?: T;
    error?: { message?: string };
  };
  if (payload.error) throw new Error(payload.error.message ?? "RPC error");
  if (payload.result === undefined) throw new Error("RPC returned no result");
  return payload.result;
}

function splitWords(value: string) {
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  return hex.match(/.{1,64}/g) ?? [];
}

function decodeUint(value: string) {
  return BigInt(value);
}

function decodeSignedWord(word: string) {
  const unsigned = BigInt(`0x${word}`);
  const signBit = BigInt(1) << BigInt(255);
  return unsigned & signBit
    ? unsigned - (BigInt(1) << BigInt(256))
    : unsigned;
}

function scaledNumber(value: bigint, decimals: number) {
  return Number(value) / 10 ** decimals;
}

function tokenAmountToAtoms(value: number, decimals: number) {
  const fixed = value.toFixed(Math.min(decimals, 8));
  const [whole, fraction = ""] = fixed.split(".");
  const paddedFraction = fraction.padEnd(decimals, "0");
  return (
    BigInt(whole) * BigInt(10) ** BigInt(decimals) +
    BigInt(paddedFraction || "0")
  ).toString();
}

function readPositiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
