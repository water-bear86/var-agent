# BreakMaker — submission copy

**Live MVP:** https://var-agent.vercel.app
**Public source:** https://github.com/water-bear86/var-agent

## One-line pitch

BreakMaker detects executable price breaks across canonical Robinhood Chain
markets and independent fair value, then gives autonomous agents the
safety-checked evidence as machine-readable JSON.

## Product description

Onchain assets can drift away from their independent reference, but a charted
price difference is not automatically executable or safe. BreakMaker requests
simultaneous Uniswap bid and ask quotes, normalizes a Chainlink reference price,
and checks the relevant Robinhood asset state before issuing a signal.

The dashboard exposes the complete decision surface: best executable edge,
distance to the alert threshold, quote route, oracle freshness, corporate-action
multiplier state, token pauses, and the raw evidence packet. Agents can consume
the same result from `/api/signal/latest`. LIVE mode defaults to the continuous
WETH/USDG market and supports 15 configured markets through one consistent
evidence contract. `/api/opportunities` updates every 15 seconds, covers the
full universe within 45 seconds, and ranks actionable, safety-valid executable
edge first. A daily `/api/discovery` job searches Robinhood's canonical registry
and Chainlink's official feed directories for independently verifiable additions. The
endpoints are currently open for inspection; the existing x402 gate can be
restored without changing the signal contract.

## Demo script (60 seconds)

1. Open LIVE mode and show the scanner ranking every eligible market.
2. Select the first tradable result, then switch to TSLA and show the contract,
   session, oracle, and quote evidence update together.
3. Point to the current decision, best executable edge, and distance to alert.
4. Show that the bid and ask are executable Uniswap quotes, not a decorative
   market price.
5. Open the safety checks for Chainlink freshness, token pauses, and the
   corporate-action multiplier.
6. Open the raw JSON packet and the canonical token contract evidence.
7. Switch to REPLAY to show how a qualifying dislocation changes the decision
   surface and produces a complete signal packet.

## Honesty note

LIVE mode uses current upstream data and never substitutes replay values.
REPLAY is a clearly labelled deterministic demonstration. BreakMaker does not
execute trades, custody funds, or promise that a detected dislocation is
profitable after gas, liquidity, latency, and jurisdictional constraints.
