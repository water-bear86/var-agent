import {
  MARKET_ASSETS,
  type OracleNetwork,
} from "./assets";
import { ORACLE_NETWORKS } from "./market";
import {
  getRuntimeCacheValue,
  setRuntimeCacheValue,
} from "./runtime-cache";
import type {
  DiscoveryCandidate,
  DiscoveryReport,
} from "./types";

const ROBINHOOD_ASSET_REGISTRY = "https://api.robinhood.com/rhj/assets";
const ROBINHOOD_RPC =
  process.env.ROBINHOOD_RPC_URL ??
  "https://rpc.mainnet.chain.robinhood.com";
const DISCOVERY_CACHE_KEY = "independent-feed-discovery-v1";
const DISCOVERY_TTL_SECONDS = 48 * 60 * 60;
const DISCOVERY_INTERVAL_MS = 24 * 60 * 60 * 1_000;
const FEED_DIRECTORIES: Record<OracleNetwork, string> = {
  ethereum: "https://reference-data-directory.vercel.app/feeds-mainnet.json",
  optimism:
    "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-optimism-1.json",
  arbitrum:
    "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-arbitrum-1.json",
  bnb: "https://reference-data-directory.vercel.app/feeds-bsc-mainnet.json",
};
const NETWORK_PRIORITY: OracleNetwork[] = [
  "ethereum",
  "optimism",
  "arbitrum",
  "bnb",
];

type RobinhoodRegistryAsset = {
  tokenSymbol?: string;
  tokenName?: string;
  status?: string;
  deployments?: Array<{
    contractAddress?: string;
    chainId?: number;
  }>;
  tradingCapabilities?: Record<
    string,
    Record<string, string | undefined> | undefined
  >;
};

type RobinhoodRegistryResponse = {
  assets?: RobinhoodRegistryAsset[];
};

type ChainlinkDirectoryFeed = {
  name?: string;
  proxyAddress?: string | null;
  feedCategory?: string;
  feedType?: string;
  heartbeat?: number | string | null;
  docs?: {
    assetClass?: string;
    baseAsset?: string;
    quoteAsset?: string;
    blockchainName?: string;
    marketHours?: string;
  };
};

type FeedMatch = {
  network: OracleNetwork;
  feed: ChainlinkDirectoryFeed;
};

export async function getDiscoveryReport(
  forceRefresh = false,
): Promise<DiscoveryReport> {
  if (!forceRefresh) {
    const cached = await getRuntimeCacheValue<DiscoveryReport>(
      DISCOVERY_CACHE_KEY,
    );
    if (
      cached &&
      Date.parse(cached.nextRefreshAt) > Date.now()
    ) {
      return cached;
    }
  }

  const report = await discoverIndependentFeeds();
  await setRuntimeCacheValue(
    DISCOVERY_CACHE_KEY,
    report,
    DISCOVERY_TTL_SECONDS,
    ["discovery"],
  );
  return report;
}

async function discoverIndependentFeeds(): Promise<DiscoveryReport> {
  const checkedAt = new Date();
  const warnings: string[] = [];
  const [robinhoodResult, ...directoryResults] = await Promise.allSettled([
    fetchJson<RobinhoodRegistryResponse>(ROBINHOOD_ASSET_REGISTRY),
    ...NETWORK_PRIORITY.map((network) =>
      fetchJson<ChainlinkDirectoryFeed[]>(FEED_DIRECTORIES[network]),
    ),
  ]);

  if (robinhoodResult.status === "rejected") {
    throw new Error("Robinhood's canonical asset registry is unavailable");
  }

  const feedMatches = new Map<string, FeedMatch[]>();
  directoryResults.forEach((result, index) => {
    const network = NETWORK_PRIORITY[index];
    if (result.status === "rejected") {
      warnings.push(`${ORACLE_NETWORKS[network].name} feed directory unavailable`);
      return;
    }
    for (const feed of result.value) {
      const symbol = normalizedFeedSymbol(feed);
      if (!symbol || !isEligibleFeed(feed)) continue;
      const matches = feedMatches.get(symbol) ?? [];
      matches.push({ network, feed });
      feedMatches.set(symbol, matches);
    }
  });

  const registryAssets = robinhoodResult.value.assets ?? [];
  const candidates: DiscoveryCandidate[] = [];
  let rejectedCandidates = 0;
  const matchedAssets: Array<{
    asset: RobinhoodRegistryAsset;
    symbol: string;
    tokenAddress: string;
    selected: FeedMatch & { feed: ChainlinkDirectoryFeed & { proxyAddress: string } };
  }> = [];
  for (const asset of registryAssets) {
    const symbol = asset.tokenSymbol?.trim().toUpperCase();
    const tokenAddress = asset.deployments?.find(
      (deployment) => deployment.chainId === 4663,
    )?.contractAddress;
    if (
      !symbol ||
      !tokenAddress ||
      asset.status !== "ASSET_STATUS_ACTIVE" ||
      !isTradable(asset)
    ) {
      continue;
    }

    const selected = selectBestFeed(feedMatches.get(symbol) ?? []);
    if (!selected?.feed.proxyAddress) continue;
    matchedAssets.push({
      asset,
      symbol,
      tokenAddress,
      selected: selected as FeedMatch & {
        feed: ChainlinkDirectoryFeed & { proxyAddress: string };
      },
    });
  }

  for (let index = 0; index < matchedAssets.length; index += 4) {
    const batch = matchedAssets.slice(index, index + 4);
    const validated = await Promise.all(
      batch.map(async ({ asset, symbol, tokenAddress, selected }) => {
        const registered = Object.values(MARKET_ASSETS).some(
          (config) =>
            config.symbol === symbol &&
            config.tokenAddress.toLowerCase() === tokenAddress.toLowerCase(),
        );
        const validation = await validateCandidate(
          tokenAddress,
          selected.network,
          selected.feed.proxyAddress,
        );
        const readyForReview =
          !registered &&
          validation.tokenContractVerified &&
          validation.oracleContractVerified &&
          validation.oracleRoundVerified;

        return {
          symbol,
          name:
            asset.tokenName?.replace(" • Robinhood Token", "") ?? symbol,
          tokenAddress,
          oracleAddress: selected.feed.proxyAddress,
          oracleNetwork: selected.network,
          oracleChainId: ORACLE_NETWORKS[selected.network].chainId,
          oracleName: `Chainlink ${symbol} / USD`,
          marketHours: selected.feed.docs?.marketHours ?? null,
          heartbeatSeconds: parsePositiveNumber(selected.feed.heartbeat),
          registered,
          tokenContractVerified: validation.tokenContractVerified,
          oracleContractVerified: validation.oracleContractVerified,
          oracleRoundVerified: validation.oracleRoundVerified,
          readyForReview,
          reason: registered
            ? "Already registered in the live scanner."
            : readyForReview
              ? "Canonical token and independent feed verified onchain; executable route review remains."
              : validation.reason,
        } satisfies DiscoveryCandidate;
      }),
    );
    candidates.push(...validated);
    rejectedCandidates += validated.filter(
      (candidate) => !candidate.oracleRoundVerified,
    ).length;
  }

  candidates.sort((left, right) => {
    if (left.readyForReview !== right.readyForReview) {
      return left.readyForReview ? -1 : 1;
    }
    if (left.registered !== right.registered) {
      return left.registered ? -1 : 1;
    }
    return left.symbol.localeCompare(right.symbol);
  });

  return {
    checkedAt: checkedAt.toISOString(),
    nextRefreshAt: new Date(
      checkedAt.getTime() + DISCOVERY_INTERVAL_MS,
    ).toISOString(),
    source: "robinhood_registry_x_chainlink_feed_directory",
    registeredMatches: candidates.filter((candidate) => candidate.registered)
      .length,
    newCandidates: candidates.filter((candidate) => candidate.readyForReview)
      .length,
    rejectedCandidates,
    candidates,
    warnings,
  };
}

function isEligibleFeed(feed: ChainlinkDirectoryFeed): boolean {
  const category = feed.feedCategory?.toLowerCase() ?? "";
  const type = `${feed.feedType ?? ""} ${feed.docs?.assetClass ?? ""}`.toLowerCase();
  return (
    Boolean(feed.proxyAddress?.match(/^0x[0-9a-fA-F]{40}$/)) &&
    feed.docs?.quoteAsset === "USD" &&
    !category.includes("deprecat") &&
    (type.includes("equity") || type.includes("etf"))
  );
}

function normalizedFeedSymbol(feed: ChainlinkDirectoryFeed): string | null {
  const baseAsset = feed.docs?.baseAsset?.trim().toUpperCase();
  if (baseAsset?.match(/^[A-Z][A-Z0-9.-]{0,9}$/)) return baseAsset;

  const match = feed.name?.toUpperCase().match(/^([A-Z][A-Z0-9.-]{0,9})[- /]USD/);
  return match?.[1] ?? null;
}

function selectBestFeed(matches: FeedMatch[]): FeedMatch | undefined {
  return [...matches].sort((left, right) => {
    const leftAlways = left.feed.docs?.marketHours?.includes("24/5") ? 1 : 0;
    const rightAlways = right.feed.docs?.marketHours?.includes("24/5") ? 1 : 0;
    if (leftAlways !== rightAlways) return rightAlways - leftAlways;
    return (
      NETWORK_PRIORITY.indexOf(left.network) -
      NETWORK_PRIORITY.indexOf(right.network)
    );
  })[0];
}

function isTradable(asset: RobinhoodRegistryAsset): boolean {
  return Object.values(asset.tradingCapabilities ?? {}).some((session) =>
    Object.values(session ?? {}).some(
      (status) => status === "TRADING_STATUS_TRADABLE",
    ),
  );
}

async function validateCandidate(
  tokenAddress: string,
  oracleNetwork: OracleNetwork,
  oracleAddress: string,
) {
  const network = ORACLE_NETWORKS[oracleNetwork];
  const oracleRpc = process.env[network.envName] ?? network.defaultRpcUrl;
  const [tokenCode, oracleCode, roundData, decimals] = await Promise.allSettled([
    rpc<string>(ROBINHOOD_RPC, "eth_getCode", [tokenAddress, "latest"]),
    rpc<string>(oracleRpc, "eth_getCode", [oracleAddress, "latest"]),
    rpc<string>(oracleRpc, "eth_call", [
      { to: oracleAddress, data: "0xfeaf968c" },
      "latest",
    ]),
    rpc<string>(oracleRpc, "eth_call", [
      { to: oracleAddress, data: "0x313ce567" },
      "latest",
    ]),
  ]);

  const tokenContractVerified =
    tokenCode.status === "fulfilled" && hasContractCode(tokenCode.value);
  const oracleContractVerified =
    oracleCode.status === "fulfilled" && hasContractCode(oracleCode.value);
  let oracleRoundVerified = false;
  if (roundData.status === "fulfilled" && decimals.status === "fulfilled") {
    const words = splitWords(roundData.value);
    if (words.length >= 5) {
      const answer = decodeSignedWord(words[1]);
      const updatedAt = Number(BigInt(`0x${words[3]}`));
      const precision = Number(BigInt(decimals.value));
      oracleRoundVerified =
        answer > BigInt(0) &&
        updatedAt > 0 &&
        Number.isInteger(precision) &&
        precision >= 0 &&
        precision <= 30;
    }
  }

  return {
    tokenContractVerified,
    oracleContractVerified,
    oracleRoundVerified,
    reason: !tokenContractVerified
      ? "Robinhood token contract could not be verified."
      : !oracleContractVerified
        ? "Chainlink proxy contract could not be verified."
        : "Chainlink did not return a valid positive price round.",
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return (await response.json()) as T;
}

async function rpc<T>(
  url: string,
  method: string,
  params: unknown[],
): Promise<T> {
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

function hasContractCode(value: string): boolean {
  return value !== "0x" && value !== "0x0" && value.length > 4;
}

function splitWords(value: string): string[] {
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  return hex.match(/.{1,64}/g) ?? [];
}

function decodeSignedWord(word: string): bigint {
  const unsigned = BigInt(`0x${word}`);
  const signBit = BigInt(1) << BigInt(255);
  return unsigned & signBit
    ? unsigned - (BigInt(1) << BigInt(256))
    : unsigned;
}

function parsePositiveNumber(value: number | string | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
