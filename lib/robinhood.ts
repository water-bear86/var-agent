import type { FeedStatus, RobinhoodAsset } from "./types";
import { EQUITY_MARKET_ASSET_SYMBOLS } from "./assets";

const CHAIN_ID = 4663 as const;
const DEFAULT_RPC = "https://robinhoodchain.blockscout.com/api/eth-rpc";
const DEFAULT_EXPLORER_API = "https://robinhoodchain.blockscout.com/api/v2";
const TRACKED_SYMBOLS = EQUITY_MARKET_ASSET_SYMBOLS;

type SearchResult = {
  items?: Array<{
    address_hash?: string;
    exchange_rate?: string | null;
    holders_count?: number | string | null;
    is_verified_via_admin_panel?: boolean;
    name?: string;
    symbol?: string;
    token_type?: string;
    type?: string;
  }>;
};

export async function getRobinhoodFeedStatus(): Promise<FeedStatus> {
  const rpcUrl = process.env.ROBINHOOD_RPC_URL ?? DEFAULT_RPC;
  const explorerApi =
    process.env.ROBINHOOD_EXPLORER_API_ORIGIN ?? DEFAULT_EXPLORER_API;
  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();

  try {
    const [blockHex, assetResults] = await Promise.all([
      rpc<string>(rpcUrl, "eth_blockNumber"),
      Promise.allSettled(
        TRACKED_SYMBOLS.map((symbol) => fetchCanonicalAsset(explorerApi, symbol)),
      ),
    ]);
    const assets = assetResults.flatMap((result) =>
      result.status === "fulfilled" && result.value ? [result.value] : [],
    );

    return {
      connected: true,
      source: "robinhood-mainnet",
      chainId: CHAIN_ID,
      blockNumber: Number.parseInt(blockHex, 16),
      latencyMs: Date.now() - startedAt,
      checkedAt,
      assets,
      message:
        assets.length === TRACKED_SYMBOLS.length
          ? "Robinhood Chain mainnet and canonical Stock Token registry are responding."
          : `Robinhood Chain mainnet is responding; ${assets.length} of ${TRACKED_SYMBOLS.length} tracked tokens resolved before timeout.`,
    };
  } catch (error) {
    return {
      connected: false,
      source: "replay",
      chainId: CHAIN_ID,
      blockNumber: null,
      latencyMs: Date.now() - startedAt,
      checkedAt,
      assets: [],
      message:
        error instanceof Error
          ? error.message
          : "Robinhood Chain connectivity check failed.",
    };
  }
}

async function fetchCanonicalAsset(
  explorerApi: string,
  symbol: (typeof TRACKED_SYMBOLS)[number],
): Promise<RobinhoodAsset | null> {
  const response = await fetch(
    `${explorerApi}/search?q=${encodeURIComponent(symbol)}`,
    { cache: "no-store", signal: AbortSignal.timeout(15_000) },
  );
  if (!response.ok) throw new Error(`Robinhood explorer returned ${response.status}`);

  const payload = (await response.json()) as SearchResult;
  const match = payload.items?.find(
    (item) =>
      item.type === "token" &&
      item.token_type === "ERC-20" &&
      item.symbol === symbol &&
      item.is_verified_via_admin_panel === true &&
      item.name?.includes("Robinhood Token"),
  );
  if (!match?.address_hash || !match.name) return null;

  return {
    symbol,
    name: match.name,
    address: match.address_hash,
    priceUsd: parseNullableNumber(match.exchange_rate),
    holders: parseNullableNumber(match.holders_count),
  };
}

async function rpc<T>(url: string, method: string): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Robinhood RPC returned ${response.status}`);

  const payload = (await response.json()) as {
    result?: T;
    error?: { message?: string };
  };
  if (payload.error) throw new Error(payload.error.message ?? "Robinhood RPC error");
  if (payload.result === undefined) throw new Error("Robinhood RPC returned no result");
  return payload.result;
}

function parseNullableNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
