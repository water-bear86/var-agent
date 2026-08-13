import { detectRwaAnomaly } from "./signals";
import type { EvidenceRow, RwaPoint } from "./types";

export const NVDA_TOKEN_ADDRESS =
  "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC";

export const replayPoints: RwaPoint[] = [
  { second: 0, label: "14:30:00", tokenPrice: 205.92, fairValue: 205.9, premiumPct: 0.01, oracleAgeSeconds: 8, uiMultiplier: 1 },
  { second: 5, label: "14:30:05", tokenPrice: 205.97, fairValue: 205.94, premiumPct: 0.01, oracleAgeSeconds: 9, uiMultiplier: 1 },
  { second: 10, label: "14:30:10", tokenPrice: 206.02, fairValue: 205.99, premiumPct: 0.01, oracleAgeSeconds: 11, uiMultiplier: 1 },
  { second: 15, label: "14:30:15", tokenPrice: 206.08, fairValue: 206.04, premiumPct: 0.02, oracleAgeSeconds: 12, uiMultiplier: 1 },
  { second: 20, label: "14:30:20", tokenPrice: 206.14, fairValue: 206.11, premiumPct: 0.01, oracleAgeSeconds: 10, uiMultiplier: 1 },
  { second: 25, label: "14:30:25", tokenPrice: 206.2, fairValue: 206.16, premiumPct: 0.02, oracleAgeSeconds: 13, uiMultiplier: 1 },
  { second: 30, label: "14:30:30", tokenPrice: 206.27, fairValue: 206.22, premiumPct: 0.02, oracleAgeSeconds: 14, uiMultiplier: 1 },
  { second: 35, label: "14:30:35", tokenPrice: 207.01, fairValue: 206.28, premiumPct: 0.35, oracleAgeSeconds: 16, uiMultiplier: 1 },
  { second: 40, label: "14:30:40", tokenPrice: 208.42, fairValue: 206.31, premiumPct: 1.02, oracleAgeSeconds: 17, uiMultiplier: 1 },
  { second: 45, label: "14:30:45", tokenPrice: 213.34, fairValue: 206.35, premiumPct: 3.39, oracleAgeSeconds: 18, uiMultiplier: 1 },
  { second: 50, label: "14:30:50", tokenPrice: 211.82, fairValue: 206.41, premiumPct: 2.62, oracleAgeSeconds: 20, uiMultiplier: 1 },
  { second: 55, label: "14:30:55", tokenPrice: 209.18, fairValue: 206.46, premiumPct: 1.32, oracleAgeSeconds: 22, uiMultiplier: 1 },
  { second: 60, label: "14:31:00", tokenPrice: 207.03, fairValue: 206.51, premiumPct: 0.25, oracleAgeSeconds: 7, uiMultiplier: 1 },
];

export const replaySignal = detectRwaAnomaly(replayPoints.slice(0, 10), {
  asset: "NVDA",
  tokenAddress: NVDA_TOKEN_ADDRESS,
  observedAt: "2026-07-20T14:30:45.000Z",
})!;

export const evidenceRows: EvidenceRow[] = [
  {
    time: "14:30:45",
    signal: "PREMIUM DISLOCATION",
    tone: "danger",
    asset: "NVDA",
    premium: "+3.39%",
    oracleAge: "18s",
    confidence: replaySignal.confidence,
    contract: NVDA_TOKEN_ADDRESS,
  },
  {
    time: "14:22:18",
    signal: "ORACLE STALE",
    tone: "warning",
    asset: "TSLA",
    premium: "+0.41%",
    oracleAge: "143s",
    confidence: 91,
    contract: "0x322F0929c4625eD5bAd873c95208D54E1c003b2d",
  },
  {
    time: "13:58:02",
    signal: "MULTIPLIER PENDING",
    tone: "info",
    asset: "SPY",
    premium: "normalized",
    oracleAge: "12s",
    confidence: 82,
    contract: "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C",
  },
  {
    time: "13:41:29",
    signal: "ORACLE PAUSED",
    tone: "warning",
    asset: "AAPL",
    premium: "—",
    oracleAge: "paused",
    confidence: 96,
    contract: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9",
  },
];
