import {
  DEFAULT_MARKET_ASSET,
  MARKET_ASSETS,
  MARKET_ASSET_SYMBOLS,
  type MarketAsset,
} from "./assets";
import {
  getExecutableVenueState,
  getLiveMarketSnapshot,
} from "./market";
import {
  EXECUTION_COST_BUFFER_PCT,
  PREMIUM_THRESHOLD_PCT,
} from "./signals";
import {
  getRuntimeCacheValue,
  setRuntimeCacheValue,
} from "./runtime-cache";
import type {
  MarketSnapshot,
  OpportunityScan,
  OpportunityQuoteBand,
  OpportunityScanResult,
} from "./types";

const SCAN_BATCH_SIZE = 3;
const CONFIRMATION_BATCH_SIZE = 2;
const CONFIRMATION_CANDIDATE_COUNT = 2;
const SCAN_CACHE_MS = 10_000;
const ROTATING_ASSET_COUNT = 5;
const MAX_RESULT_AGE_MS = 180_000;
const SCAN_STATE_CACHE_KEY = "rolling-opportunity-scan-v1";
const SCAN_STATE_TTL_SECONDS = 10 * 60;
const WATCH_THRESHOLD_PCT = 0.25;
export const CONFIRMATION_NOTIONALS_USD = [100, 500, 2_000] as const;
export const SCAN_REFRESH_SECONDS = 15;

type RollingScanState = {
  cursor: number;
  results: Partial<Record<MarketAsset, OpportunityScanResult>>;
};

let cachedScan:
  | {
      expiresAt: number;
      promise: Promise<OpportunityScan>;
    }
  | undefined;

export function scanLiveMarkets(options?: {
  fullScan?: boolean;
}): Promise<OpportunityScan> {
  if (options?.fullScan) return runLiveScan(true);

  const now = Date.now();
  if (cachedScan && cachedScan.expiresAt > now) return cachedScan.promise;

  const promise = runLiveScan(false);
  cachedScan = {
    expiresAt: now + SCAN_CACHE_MS,
    promise,
  };
  void promise.catch(() => {
    if (cachedScan?.promise === promise) cachedScan = undefined;
  });
  return promise;
}

export function rankMarketSnapshots(
  snapshots: MarketSnapshot[],
): OpportunityScanResult[] {
  return snapshots
    .map(toScanResult)
    .sort(compareScanResults)
    .map((result, index) => ({ ...result, rank: index + 1 }));
}

export function resetOpportunityScanCacheForTests() {
  cachedScan = undefined;
}

async function runLiveScan(fullScan: boolean): Promise<OpportunityScan> {
  const startedAt = Date.now();
  const previous =
    (await getRuntimeCacheValue<RollingScanState>(SCAN_STATE_CACHE_KEY)) ?? {
      cursor: 0,
      results: {},
    };
  const alwaysScanned = MARKET_ASSET_SYMBOLS.filter(
    (asset) => MARKET_ASSETS[asset].sessionLabel === "24/7",
  );
  const rotatingAssets = MARKET_ASSET_SYMBOLS.filter(
    (asset) => MARKET_ASSETS[asset].sessionLabel !== "24/7",
  );
  const batchCount = Math.max(
    1,
    Math.ceil(rotatingAssets.length / ROTATING_ASSET_COUNT),
  );
  const batch = previous.cursor % batchCount;
  const rotationStart = batch * ROTATING_ASSET_COUNT;
  const scannedThisTick = fullScan
    ? MARKET_ASSET_SYMBOLS
    : [
        ...alwaysScanned,
        ...rotatingAssets.slice(
          rotationStart,
          rotationStart + ROTATING_ASSET_COUNT,
        ),
      ];
  const snapshots: MarketSnapshot[] = [];
  const unavailable: OpportunityScanResult[] = [];

  for (let index = 0; index < scannedThisTick.length; index += SCAN_BATCH_SIZE) {
    const requestBatch = scannedThisTick.slice(index, index + SCAN_BATCH_SIZE);
    const settled = await Promise.allSettled(
      requestBatch.map((asset) => getLiveMarketSnapshot(asset)),
    );

    settled.forEach((result, batchIndex) => {
      const asset = requestBatch[batchIndex];
      if (result.status === "fulfilled") {
        snapshots.push(result.value);
      } else {
        unavailable.push(unavailableResult(asset));
      }
    });
  }

  const broadResults = rankMarketSnapshots(snapshots);
  const candidates = broadResults
    .filter((result) => result.tradable)
    .slice(0, CONFIRMATION_CANDIDATE_COUNT);
  const confirmedResults = new Map<MarketAsset, OpportunityScanResult>();

  for (const candidate of candidates) {
    confirmedResults.set(candidate.asset, await confirmCandidate(candidate));
  }

  const nextResultMap = { ...previous.results };
  for (const result of broadResults) {
    nextResultMap[result.asset] =
      confirmedResults.get(result.asset) ?? markBroadResultUnconfirmed(result);
  }
  for (const result of unavailable) nextResultMap[result.asset] = result;

  const now = Date.now();
  const results = MARKET_ASSET_SYMBOLS.map((asset) => {
    const result = nextResultMap[asset];
    if (!result) {
      return unavailableResult(
        asset,
        "Waiting for this market's first rolling scan.",
      );
    }
    if (now - Date.parse(result.observedAt) > MAX_RESULT_AGE_MS) {
      return unavailableResult(
        asset,
        "The cached result expired before the next rolling scan.",
      );
    }
    return result;
  })
    .sort(compareScanResults)
    .map((result, index) => ({ ...result, rank: index + 1 }));
  const observedAt = new Date().toISOString();

  await setRuntimeCacheValue<RollingScanState>(
    SCAN_STATE_CACHE_KEY,
    {
      cursor: fullScan ? 0 : (batch + 1) % batchCount,
      results: Object.fromEntries(
        results.map((result) => [result.asset, result]),
      ) as Partial<Record<MarketAsset, OpportunityScanResult>>,
    },
    SCAN_STATE_TTL_SECONDS,
    ["scanner"],
  );

  return {
    observedAt,
    scanDurationMs: Date.now() - startedAt,
    scannedAssets: results.length,
    tradableCount: results.filter((result) => result.tradable).length,
    actionableCount: results.filter((result) => result.actionable).length,
    watchCount: results.filter((result) => result.classification === "watch")
      .length,
    confirmedCount: results.filter(
      (result) => result.confirmationStatus === "confirmed",
    ).length,
    primaryAsset: results[0]?.asset ?? DEFAULT_MARKET_ASSET,
    refreshAfterSeconds: SCAN_REFRESH_SECONDS,
    confirmationNotionalsUsd: [...CONFIRMATION_NOTIONALS_USD],
    rotation: {
      batch: batch + 1,
      batchCount,
      scannedThisTick,
      fullSweepSeconds: SCAN_REFRESH_SECONDS * batchCount,
      maxResultAgeSeconds: MAX_RESULT_AGE_MS / 1_000,
    },
    scope: "registered_markets_with_executable_route_and_independent_reference",
    results,
  };
}

function toScanResult(snapshot: MarketSnapshot): OpportunityScanResult {
  const fairValueUsd = snapshot.oracle.normalizedFairValueUsd;
  const bidUsd = snapshot.venue.bidUsd;
  const askUsd = snapshot.venue.askUsd;
  const edge = calculateEdge(bidUsd, askUsd, fairValueUsd);
  const tradable =
    snapshot.status === "ready" &&
    snapshot.venue.executable &&
    edge.bestEdgePct !== null;
  const estimatedCostsPct = tradable ? EXECUTION_COST_BUFFER_PCT : null;
  const netEdgePct =
    edge.bestEdgePct === null
      ? null
      : edge.bestEdgePct - EXECUTION_COST_BUFFER_PCT;
  const classification = classifyOpportunity(tradable, netEdgePct);

  return {
    rank: 0,
    asset: snapshot.asset,
    assetClass: snapshot.assetClass,
    sessionLabel: snapshot.sessionLabel,
    status: snapshot.status,
    tradable,
    actionable: classification === "actionable",
    classification,
    bestSide: edge.bestSide,
    bestEdgePct: edge.bestEdgePct,
    estimatedCostsPct,
    netEdgePct,
    distanceToAlertPct:
      netEdgePct === null
        ? null
        : Math.max(0, PREMIUM_THRESHOLD_PCT - netEdgePct),
    bidUsd,
    askUsd,
    fairValueUsd,
    spreadPct: snapshot.venue.spreadPct,
    quoteSizeTokens: snapshot.quoteSizeTokens,
    oracleAgeSeconds: snapshot.oracle.ageSeconds,
    confirmationStatus: "broad",
    confirmedNotionalUsd: null,
    quoteBands: [],
    observedAt: snapshot.observedAt,
    message: snapshot.message,
  };
}

async function confirmCandidate(
  result: OpportunityScanResult,
): Promise<OpportunityScanResult> {
  if (!result.tradable || result.fairValueUsd === null) return result;

  const quoteBands: OpportunityQuoteBand[] = [];
  for (
    let index = 0;
    index < CONFIRMATION_NOTIONALS_USD.length;
    index += CONFIRMATION_BATCH_SIZE
  ) {
    const batch = CONFIRMATION_NOTIONALS_USD.slice(
      index,
      index + CONFIRMATION_BATCH_SIZE,
    );
    const settled = await Promise.allSettled(
      batch.map((notionalUsd) =>
        confirmQuoteBand(result.asset, result.fairValueUsd!, notionalUsd),
      ),
    );
    settled.forEach((bandResult, batchIndex) => {
      const notionalUsd = batch[batchIndex];
      quoteBands.push(
        bandResult.status === "fulfilled"
          ? bandResult.value
          : unavailableQuoteBand(notionalUsd, result.fairValueUsd!),
      );
    });
  }

  const bestBand = quoteBands
    .filter((band) => band.status === "confirmed")
    .sort(
      (left, right) =>
        (right.netEdgePct ?? Number.NEGATIVE_INFINITY) -
        (left.netEdgePct ?? Number.NEGATIVE_INFINITY),
    )[0];
  if (!bestBand) {
    return {
      ...result,
      actionable: false,
      classification: result.tradable ? "ready" : "blocked",
      confirmationStatus: "failed",
      quoteBands,
    };
  }

  const classification = classifyOpportunity(true, bestBand.netEdgePct);
  return {
    ...result,
    actionable: classification === "actionable",
    classification,
    bestSide: bestBand.bestSide,
    bestEdgePct: bestBand.bestEdgePct,
    estimatedCostsPct: bestBand.estimatedCostsPct,
    netEdgePct: bestBand.netEdgePct,
    distanceToAlertPct:
      bestBand.netEdgePct === null
        ? null
        : Math.max(0, PREMIUM_THRESHOLD_PCT - bestBand.netEdgePct),
    bidUsd: bestBand.bidUsd,
    askUsd: bestBand.askUsd,
    spreadPct: bestBand.spreadPct,
    quoteSizeTokens: bestBand.quoteSizeTokens,
    confirmationStatus: "confirmed",
    confirmedNotionalUsd: bestBand.notionalUsd,
    quoteBands,
    message: `${result.message} Best net edge confirmed at $${bestBand.notionalUsd.toLocaleString()} notional.`,
  };
}

function markBroadResultUnconfirmed(
  result: OpportunityScanResult,
): OpportunityScanResult {
  if (!result.tradable) return result;
  return {
    ...result,
    actionable: false,
    classification: "ready",
  };
}

async function confirmQuoteBand(
  asset: MarketAsset,
  fairValueUsd: number,
  notionalUsd: number,
): Promise<OpportunityQuoteBand> {
  const quoteSizeTokens = notionalUsd / fairValueUsd;
  const venue = await getExecutableVenueState(asset, quoteSizeTokens);
  const edge = calculateEdge(venue.bidUsd, venue.askUsd, fairValueUsd);
  const netEdgePct =
    edge.bestEdgePct === null
      ? null
      : edge.bestEdgePct - EXECUTION_COST_BUFFER_PCT;

  return {
    notionalUsd,
    quoteSizeTokens,
    status: "confirmed",
    bestSide: edge.bestSide,
    bestEdgePct: edge.bestEdgePct,
    estimatedCostsPct: EXECUTION_COST_BUFFER_PCT,
    netEdgePct,
    bidUsd: venue.bidUsd,
    askUsd: venue.askUsd,
    spreadPct: venue.spreadPct,
  };
}

function unavailableQuoteBand(
  notionalUsd: number,
  fairValueUsd: number,
): OpportunityQuoteBand {
  return {
    notionalUsd,
    quoteSizeTokens: notionalUsd / fairValueUsd,
    status: "no_quote",
    bestSide: null,
    bestEdgePct: null,
    estimatedCostsPct: null,
    netEdgePct: null,
    bidUsd: null,
    askUsd: null,
    spreadPct: null,
  };
}

function calculateEdge(
  bidUsd: number | null,
  askUsd: number | null,
  fairValueUsd: number | null,
) {
  if (fairValueUsd === null || bidUsd === null || askUsd === null) {
    return {
      bestSide: null,
      bestEdgePct: null,
    } satisfies Pick<OpportunityScanResult, "bestSide" | "bestEdgePct">;
  }

  const sellEdgePct = ((bidUsd / fairValueUsd) - 1) * 100;
  const buyEdgePct = (1 - (askUsd / fairValueUsd)) * 100;
  return sellEdgePct >= buyEdgePct
    ? { bestSide: "sell" as const, bestEdgePct: sellEdgePct }
    : { bestSide: "buy" as const, bestEdgePct: buyEdgePct };
}

function classifyOpportunity(
  tradable: boolean,
  netEdgePct: number | null,
): OpportunityScanResult["classification"] {
  if (!tradable || netEdgePct === null) return "blocked";
  if (netEdgePct >= PREMIUM_THRESHOLD_PCT) return "actionable";
  if (netEdgePct >= WATCH_THRESHOLD_PCT) return "watch";
  return "ready";
}

function unavailableResult(
  asset: MarketAsset,
  message = "The market could not be completed during this scan.",
): OpportunityScanResult {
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
    confirmationStatus: "failed",
    confirmedNotionalUsd: null,
    quoteBands: [],
    observedAt: new Date().toISOString(),
    message,
  };
}

function compareScanResults(
  left: OpportunityScanResult,
  right: OpportunityScanResult,
) {
  if (left.actionable !== right.actionable) return left.actionable ? -1 : 1;
  if (left.classification !== right.classification) {
    const priority = {
      actionable: 0,
      watch: 1,
      ready: 2,
      blocked: 3,
    } as const;
    return priority[left.classification] - priority[right.classification];
  }
  if (left.tradable !== right.tradable) return left.tradable ? -1 : 1;

  if (left.tradable && right.tradable) {
    const edgeDifference =
      (right.netEdgePct ?? Number.NEGATIVE_INFINITY) -
      (left.netEdgePct ?? Number.NEGATIVE_INFINITY);
    if (edgeDifference !== 0) return edgeDifference;
  }

  if (left.asset === DEFAULT_MARKET_ASSET) return -1;
  if (right.asset === DEFAULT_MARKET_ASSET) return 1;

  const leftIndex = MARKET_ASSET_SYMBOLS.indexOf(left.asset);
  const rightIndex = MARKET_ASSET_SYMBOLS.indexOf(right.asset);
  return leftIndex - rightIndex;
}
