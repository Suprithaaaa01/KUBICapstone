"use client";

import { useMemo, useState } from "react";
import {
  dollarsToBase,
  formatReturn,
  formatUsd,
  splitCollected,
  termsFromPrincipalDollars,
} from "../lib/waterfall.mjs";

const TERMS = termsFromPrincipalDollars(100_000);
const FIRST_UNITS = Number(TERMS.firstTarget);
const TOTAL_UNITS = FIRST_UNITS + Number(TERMS.secondTarget);
const COLUMNS = 40;
const DUE = 108_000;
const PRESETS = [108_000, 104_000, 100_000, 90_000, 84_000, 70_000];
const ONE_UNIT = 100_000_000; // $100 in 6-decimal base units

// Fixed pseudo-random order, so the server and the browser draw the same field.
function threshold(index: number) {
  return (Math.imul(index + 1, 2654435761) >>> 0) / 4294967296;
}

const CELLS = Array.from({ length: TOTAL_UNITS }, (_, index) => ({
  first: index < FIRST_UNITS,
  threshold: threshold(index),
}));

function money(dollars: number) {
  return `$${dollars.toLocaleString("en-US")}`;
}

/**
 * One pixel is one $100 unit. A pixel is solid when its unit gets its $100 back.
 * A class that gets back a share of that is drawn with the same share of solid pixels.
 */
export function Field() {
  const [paid, setPaid] = useState(90_000);
  const split = useMemo(() => splitCollected(TERMS, dollarsToBase(paid)), [paid]);
  const firstLevel = Math.min(1, Number(split.firstPerUnit) / ONE_UNIT);
  const secondLevel = Math.min(1, Number(split.secondPerUnit) / ONE_UNIT);
  const summary = `At ${money(paid)}, paid first units receive ${formatUsd(split.firstPerUnit)} per $100 (${formatReturn(split.firstPerUnit)}) and paid second units receive ${formatUsd(split.secondPerUnit)} (${formatReturn(split.secondPerUnit)}).`;

  return (
    <div className="field-panel">
      <div
        className="field"
        role="img"
        aria-label={`1,000 units of $100. ${summary}`}
        style={{ gridTemplateColumns: `repeat(${COLUMNS}, 1fr)` }}
      >
        {CELLS.map((cell, index) => {
          const level = cell.first ? firstLevel : secondLevel;
          return (
            <i
              key={index}
              aria-hidden="true"
              className={`cell ${cell.first ? "first" : "second"}${cell.threshold < level ? " on" : ""}`}
              style={{ "--i": index } as React.CSSProperties}
            />
          );
        })}
      </div>

      <div className="field-readout" aria-live="polite">
        <div className="first">
          <span>Paid first, per $100</span>
          <strong>{formatUsd(split.firstPerUnit)}</strong> <small>{formatReturn(split.firstPerUnit)}</small>
        </div>
        <div className="second">
          <span>Paid second, per $100</span>
          <strong>{formatUsd(split.secondPerUnit)}</strong> <small>{formatReturn(split.secondPerUnit)}</small>
        </div>
        <div>
          <span>Still owed</span>
          <strong>{formatUsd(split.stillOwed)}</strong>
        </div>
      </div>

      <div className="field-slider">
        <label htmlFor="field-paid">
          How much the farmer pays back: <strong className="num">{money(paid)}</strong> of {money(DUE)}
        </label>
        <input
          id="field-paid"
          type="range"
          min={0}
          max={DUE}
          step={500}
          value={paid}
          onChange={(event) => setPaid(Number(event.target.value))}
          aria-valuetext={money(paid)}
        />
        <div className="field-presets">
          {PRESETS.map((value) => (
            <button key={value} type="button" aria-pressed={paid === value} onClick={() => setPaid(value)}>
              {money(value)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
