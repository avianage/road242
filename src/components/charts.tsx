"use client";

import { useId, useState } from "react";

// Sized for a phone: one unit is about one pixel at 390 px wide.
const WIDTH = 326;
const HEIGHT = 132;
const LEFT = 30;
const RIGHT = 6;
const TOP = 16;
const BOTTOM = 20;
const PLOT = HEIGHT - TOP - BOTTOM;

export type Mark = {
  key: string;
  /** Under the axis. Empty to leave it out. */
  label: string;
  /** Null means nothing was logged, which is not the same as zero. */
  value: number | null;
  /** The plan, drawn beside the value. */
  planned?: number;
  /** What tapping or pointing at it says. Also used in the table. */
  text: string;
};

type Shared = {
  title: string;
  marks: Mark[];
  unit: string;
  /** What the value columns are called in the table. */
  valueName: string;
  plannedName?: string;
  ticks: number[];
  limit?: { value: number; label: string };
};

const show = (value: number) => (Math.round(value * 10) / 10).toLocaleString("en-IN");

export function Chart(props: Shared & { form: "columns" | "line" }) {
  const { title, marks, unit, ticks, limit, form, valueName, plannedName } = props;
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const low = form === "line" ? ticks[0] : 0;
  const high = ticks.at(-1)!;
  const y = (value: number) => TOP + PLOT - ((value - low) / (high - low)) * PLOT;
  const band = (WIDTH - LEFT - RIGHT) / marks.length;
  const x = (index: number) => LEFT + band * (index + 0.5);
  const points = marks.flatMap((mark, i) =>
    mark.value === null ? [] : [{ i, value: mark.value }],
  );
  const last = points.at(-1);
  const shown = active === null ? null : marks[active];
  return (
    <figure className="chart" aria-labelledby={id}>
      <figcaption id={id}>{title}</figcaption>
      {plannedName && (
        <p className="legend">
          <span data-series="value">{valueName}</span>
          <span data-series="planned">{plannedName}</span>
        </p>
      )}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        aria-hidden="true"
        onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} />
            <text x={LEFT - 6} y={y(tick) + 4} textAnchor="end">
              {show(tick)}
            </text>
          </g>
        ))}
        {active !== null && (
          <rect className="active" x={LEFT + band * active} y={TOP} width={band} height={PLOT} />
        )}
        {form === "columns" &&
          marks.map((mark, i) => (
            <Columns key={mark.key} mark={mark} x={x(i)} band={band} y={y} base={y(0)} />
          ))}
        {limit && (
          <g>
            <line
              className="limit"
              x1={LEFT}
              x2={WIDTH - RIGHT}
              y1={y(limit.value)}
              y2={y(limit.value)}
            />
            <text className="limit-label" x={WIDTH - RIGHT} y={y(limit.value) - 4} textAnchor="end">
              {limit.label}
            </text>
          </g>
        )}
        {form === "line" && (
          <>
            <polyline
              className="line"
              points={points.map((p) => `${x(p.i)},${y(p.value)}`).join(" ")}
            />
            {points.map((p) => (
              <circle key={p.i} className="dot" cx={x(p.i)} cy={y(p.value)} r={4} />
            ))}
            {last && (
              <text
                className="end-label"
                x={Math.min(x(last.i), WIDTH - RIGHT - 22)}
                y={y(last.value) - 9}
                textAnchor="middle"
              >
                {show(last.value)}
              </text>
            )}
          </>
        )}
        {marks.map((mark, i) => (
          <g key={mark.key}>
            {mark.label && (
              <text x={x(i)} y={HEIGHT - 5} textAnchor="middle">
                {mark.label}
              </text>
            )}
            <rect
              className="hit"
              x={LEFT + band * i}
              y={0}
              width={band}
              height={HEIGHT}
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          </g>
        ))}
      </svg>
      <p className="readout" aria-live="polite">
        {shown ? shown.text : <span className="muted">Tap the chart for details.</span>}
      </p>
      <details>
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">
                {valueName}, {unit}
              </th>
              {plannedName && (
                <th scope="col">
                  {plannedName}, {unit}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {marks.map((mark) => (
              <tr key={mark.key}>
                <th scope="row">{mark.key}</th>
                <td>{mark.value === null ? "Not logged" : show(mark.value)}</td>
                {plannedName && <td>{show(mark.planned ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const GAP = 2;

function Columns(props: {
  mark: Mark;
  x: number;
  band: number;
  base: number;
  y: (value: number) => number;
}) {
  const { mark, x, band, base, y } = props;
  const isPair = mark.planned !== undefined;
  const width = isPair ? Math.min(14, band / 2 - 3) : Math.min(20, band - GAP);
  const column = (value: number, left: number, series: string) => {
    // A logged zero still has to be visible, or it would look like a missing day.
    if (value <= 0) {
      return <circle className={series} cx={left + width / 2} cy={base - 2} r={2} />;
    }
    const top = Math.min(y(value), base - 2);
    const r = Math.min(4, width / 2, base - top);
    return (
      <path
        className={series}
        d={`M${left},${base}V${top + r}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}V${base}z`}
      />
    );
  };
  return (
    <>
      {mark.value !== null &&
        column(mark.value, isPair ? x - width - GAP / 2 : x - width / 2, "value")}
      {isPair && column(mark.planned!, x + GAP / 2, "planned")}
    </>
  );
}
