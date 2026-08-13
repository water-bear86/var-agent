export const USDG_TOKEN_ADDRESS =
  "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";

export type OracleNetwork = "arbitrum" | "ethereum" | "optimism" | "bnb";

export const MARKET_ASSETS = {
  WETH: {
    symbol: "WETH",
    name: "Wrapped Ether",
    assetClass: "crypto",
    sessionLabel: "24/7",
    tokenAddress: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    tokenDecimals: 18,
    oracleNetwork: "arbitrum",
    oracleAddress: "0x639Fe6ab55C921f74e7fac1ee960C0B6293ba612",
    oracleName: "Chainlink ETH / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.05,
  },
  USDE: {
    symbol: "USDE",
    name: "Ethena USDe",
    assetClass: "crypto",
    sessionLabel: "24/7",
    tokenAddress: "0x5d3a1Ff2b6BAb83b63cd9AD0787074081a52ef34",
    tokenDecimals: 18,
    oracleNetwork: "arbitrum",
    oracleAddress: "0x88AC7Bca36567525A866138F03a6F6844868E0Bc",
    oracleName: "Chainlink USDe / USD",
    oracleMaxAgeSeconds: 90_000,
    quoteSizeTokens: 250,
  },
  NVDA: {
    symbol: "NVDA",
    name: "NVIDIA",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC",
    tokenDecimals: 18,
    oracleNetwork: "ethereum",
    oracleAddress: "0x2c47b8CD75C818969b398911b70C633e280552d4",
    oracleName: "Chainlink NVDA / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  AAPL: {
    symbol: "AAPL",
    name: "Apple",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9",
    tokenDecimals: 18,
    oracleNetwork: "optimism",
    oracleAddress: "0x5241f3beaDaD396ef67035A9187c2F71D9cC58f2",
    oracleName: "Chainlink AAPL / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  SPY: {
    symbol: "SPY",
    name: "SPDR S&P 500 ETF",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C",
    tokenDecimals: 18,
    oracleNetwork: "ethereum",
    oracleAddress: "0x25efbA0d9b115D233cfA849F16BA743E8FFba2a1",
    oracleName: "Chainlink SPY / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  GOOGL: {
    symbol: "GOOGL",
    name: "Alphabet",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3",
    tokenDecimals: 18,
    oracleNetwork: "ethereum",
    oracleAddress: "0x4720bcC6f940d709D7e2F510936e611Db07C240E",
    oracleName: "Chainlink GOOGL / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  TSLA: {
    symbol: "TSLA",
    name: "Tesla",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x322F0929c4625eD5bAd873c95208D54E1c003b2d",
    tokenDecimals: 18,
    oracleNetwork: "ethereum",
    oracleAddress: "0xB204328559E17F84eE7A285036AA0d47124F85D5",
    oracleName: "Chainlink TSLA / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  AMZN: {
    symbol: "AMZN",
    name: "Amazon",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x12f190a9F9d7D37a250758b26824B97CE941bF54",
    tokenDecimals: 18,
    oracleNetwork: "optimism",
    oracleAddress: "0x55d54A8550fC9Ce4bAD8432155Ef7D1da190c411",
    oracleName: "Chainlink AMZN / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 2,
  },
  COIN: {
    symbol: "COIN",
    name: "Coinbase",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x6330D8C3178a418788dF01a47479c0ce7CCF450b",
    tokenDecimals: 18,
    oracleNetwork: "arbitrum",
    oracleAddress: "0x950DC95D4E537A14283059bADC2734977C454498",
    oracleName: "Chainlink COIN / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.5,
  },
  META: {
    symbol: "META",
    name: "Meta Platforms",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35",
    tokenDecimals: 18,
    oracleNetwork: "optimism",
    oracleAddress: "0x7125F14F85503da9A51267FC3BcB00B5d16bbB8d",
    oracleName: "Chainlink META / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.25,
  },
  MSFT: {
    symbol: "MSFT",
    name: "Microsoft",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xe93237C50D904957Cf27E7B1133b510C669c2e74",
    tokenDecimals: 18,
    oracleNetwork: "optimism",
    oracleAddress: "0xab97582664f2A24ecA411AA2B02D4C1Ae82E52a6",
    oracleName: "Chainlink MSFT / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.25,
  },
  MSTR: {
    symbol: "MSTR",
    name: "Strategy",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xec262a75e413fAfD0dF80480274532C79D42da09",
    tokenDecimals: 18,
    oracleNetwork: "optimism",
    oracleAddress: "0xE91Ac697637acd6f038055Bccdad4Fb0E7F01700",
    oracleName: "Chainlink MSTR / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.5,
  },
  QQQ: {
    symbol: "QQQ",
    name: "Invesco QQQ ETF",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xD5f3879160bc7c32ebb4dC785F8a4F505888de68",
    tokenDecimals: 18,
    oracleNetwork: "ethereum",
    oracleAddress: "0xA1D955b4E582C784583df7071B8a3Fb6d4bcaC42",
    oracleName: "Chainlink QQQ / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 0.25,
  },
  NFLX: {
    symbol: "NFLX",
    name: "Netflix",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0xE0444EF8BF4eD74f74FD73686e2ddF4C1c5591E8",
    tokenDecimals: 18,
    oracleNetwork: "bnb",
    oracleAddress: "0x1fE6c9Bd9B29e5810c2819f37dDa8559739ebeC9",
    oracleName: "Chainlink NFLX / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 1,
  },
  GME: {
    symbol: "GME",
    name: "GameStop",
    assetClass: "equity",
    sessionLabel: "24/5",
    tokenAddress: "0x1b0E319c6A659F002271B69dB8A7df2F911c153E",
    tokenDecimals: 18,
    oracleNetwork: "bnb",
    oracleAddress: "0x66cD2975d02f5F5cdEF2E05cBca12549B1a5022D",
    oracleName: "Chainlink GME / USD",
    oracleMaxAgeSeconds: 7_200,
    quoteSizeTokens: 4,
  },
} as const;

export type MarketAsset = keyof typeof MARKET_ASSETS;
export type MarketAssetConfig = (typeof MARKET_ASSETS)[MarketAsset];

export const DEFAULT_MARKET_ASSET: MarketAsset = "WETH";
export const MARKET_ASSET_SYMBOLS = Object.keys(MARKET_ASSETS) as MarketAsset[];
export const EQUITY_MARKET_ASSET_SYMBOLS = MARKET_ASSET_SYMBOLS.filter(
  (asset) => MARKET_ASSETS[asset].assetClass === "equity",
);

export function isMarketAsset(value: string | null | undefined): value is MarketAsset {
  return Boolean(value && Object.hasOwn(MARKET_ASSETS, value));
}

export function parseMarketAsset(value: string | null): MarketAsset | null {
  if (value === null) return DEFAULT_MARKET_ASSET;
  const normalized = value.trim().toUpperCase();
  return isMarketAsset(normalized) ? normalized : null;
}

export function parseQuoteSizeTokens(
  asset: MarketAsset,
  value: string | null,
): number | null {
  const defaultSize = MARKET_ASSETS[asset].quoteSizeTokens;
  if (value === null) return defaultSize;

  const parsed = Number(value);
  const minimum = defaultSize / 100;
  const maximum = defaultSize * 40;
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : null;
}
