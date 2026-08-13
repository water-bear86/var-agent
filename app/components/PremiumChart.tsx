"use client";

export type QuoteChartPoint = {
  label: string;
  tokenPrice: number;
  fairValue?: number;
  premiumPct?: number;
};

type PremiumChartProps = {
  points: QuoteChartPoint[];
  activeIndex: number;
  live?: boolean;
};

const width = 760;
const height = 260;
const plot = { left: 52, right: 26, top: 24, bottom: 34 };

export function PremiumChart({
  points,
  activeIndex,
  live = false,
}: PremiumChartProps) {
  const visible = points.slice(0, activeIndex + 1);
  const values = points.flatMap((point) =>
    point.fairValue === undefined
      ? [point.tokenPrice]
      : [point.tokenPrice, point.fairValue],
  );
  const minValue = Math.floor(Math.min(...values) - 1);
  const maxValue = Math.ceil(Math.max(...values) + 1);
  const range = Math.max(maxValue - minValue, 1);
  const ticks = Array.from({ length: 5 }, (_, index) => minValue + (range / 4) * index);
  const x = (index: number) =>
    plot.left +
    (index / Math.max(points.length - 1, 1)) *
      (width - plot.left - plot.right);
  const y = (value: number) =>
    plot.top +
    ((maxValue - value) / range) * (height - plot.top - plot.bottom);
  const tokenPolyline = visible
    .map((point, index) => `${x(index)},${y(point.tokenPrice)}`)
    .join(" ");
  const fairPolyline = visible
    .flatMap((point, index) =>
      point.fairValue === undefined ? [] : [`${x(index)},${y(point.fairValue)}`],
    )
    .join(" ");
  const shockIndex = points.findIndex(
    (point) =>
      point.premiumPct !== undefined && Math.abs(point.premiumPct) >= 2,
  );
  const shockVisible = shockIndex >= 0 && activeIndex >= shockIndex;
  const currentPoint = visible.at(-1);
  const currentIndex = visible.length - 1;
  const labelStep = Math.max(1, Math.ceil(points.length / 6));

  return (
    <svg
      className="chart-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={
        live
          ? "Live executable midpoint and Chainlink normalized fair value"
          : "Robinhood token quote and normalized fair value over the replay timeline"
      }
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            className="chart-grid"
            x1={plot.left}
            x2={width - plot.right}
            y1={y(tick)}
            y2={y(tick)}
          />
          <text
            className="chart-axis-label"
            x={plot.left - 10}
            y={y(tick) + 3}
            textAnchor="end"
          >
            ${tick.toFixed(0)}
          </text>
        </g>
      ))}

      <polyline className="chart-line-token" points={tokenPolyline} />
      {fairPolyline ? (
        <polyline className="chart-line-fair" points={fairPolyline} />
      ) : null}

      {currentPoint ? (
        <circle
          className="current-quote-dot"
          cx={x(currentIndex)}
          cy={y(currentPoint.tokenPrice)}
          r="4"
        />
      ) : null}

      {shockVisible ? (
        <g>
          <line
            className="shock-line"
            x1={x(shockIndex)}
            x2={x(shockIndex)}
            y1={plot.top}
            y2={height - plot.bottom}
          />
          <circle
            className="shock-dot"
            cx={x(shockIndex)}
            cy={y(points[shockIndex].tokenPrice)}
            r="5"
          />
          <rect
            x={x(shockIndex) - 66}
            y={7}
            width="132"
            height="22"
            rx="2"
            fill="#071014"
            stroke="#ff554d"
          />
          <text
            className="shock-label"
            x={x(shockIndex)}
            y={22}
            textAnchor="middle"
          >
            DISLOCATION DETECTED
          </text>
        </g>
      ) : null}

      {points.map((point, index) => {
        if (
          index % labelStep !== 0 &&
          index !== shockIndex &&
          index !== points.length - 1
        ) {
          return null;
        }
        return (
          <text
            className={`chart-tick ${index === activeIndex ? "active" : ""}`}
            key={point.label}
            x={x(index)}
            y={height - 9}
            textAnchor="middle"
          >
            {point.label.slice(-5)}
          </text>
        );
      })}
    </svg>
  );
}
