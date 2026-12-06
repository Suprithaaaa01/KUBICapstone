/**
 * Same split the HarvestLoan contract uses.
 * Amounts are token base units (6 decimals in the demo asset).
 * Paid-first is filled to its cap before paid-second receives anything.
 * Paid-second takes the loss first. Neither group is paid above its cap.
 */

export function termsFromPrincipalDollars(principalDollars) {
  if (!Number.isInteger(principalDollars) || principalDollars < 500 || principalDollars % 500 !== 0) {
    throw new Error("Loan amount must be a multiple of $500.");
  }
  const scale = 1_000_000n;
  return {
    unit: 100n * scale,
    firstTarget: BigInt(principalDollars) / 125n,
    secondTarget: BigInt(principalDollars) / 500n,
    firstCapPerUnit: 105n * scale,
    secondCapPerUnit: 120n * scale,
  };
}

export function dollarsToBase(dollars) {
  if (!Number.isInteger(dollars) || dollars < 0) {
    throw new Error("Use a whole dollar amount.");
  }
  return BigInt(dollars) * 1_000_000n;
}

export function repaymentDue(terms) {
  return terms.firstTarget * terms.firstCapPerUnit + terms.secondTarget * terms.secondCapPerUnit;
}

export function splitCollected(terms, collected) {
  if (collected < 0n) throw new Error("Collected amount cannot be negative.");
  const firstCap = terms.firstTarget * terms.firstCapPerUnit;
  const secondCap = terms.secondTarget * terms.secondCapPerUnit;
  const due = firstCap + secondCap;

  let firstPool = 0n;
  let secondPool = 0n;
  let surplus = 0n;
  if (collected <= firstCap) {
    firstPool = collected;
  } else if (collected <= due) {
    firstPool = firstCap;
    secondPool = collected - firstCap;
  } else {
    firstPool = firstCap;
    secondPool = secondCap;
    surplus = collected - due;
  }

  const firstPerUnit = firstPool / terms.firstTarget;
  const secondPerUnit = secondPool / terms.secondTarget;
  return {
    due,
    firstCap,
    secondCap,
    firstPool,
    secondPool,
    surplus,
    firstPerUnit,
    secondPerUnit,
    firstDust: firstPool - firstPerUnit * terms.firstTarget,
    secondDust: secondPool - secondPerUnit * terms.secondTarget,
    stillOwed: collected >= due ? 0n : due - collected,
  };
}

export function holderPayout(units, perUnit) {
  return units * perUnit;
}

export function formatReturn(perUnit) {
  const invested = 100n * 1_000_000n;
  const milli = ((perUnit - invested) * 100000n) / invested;
  const negative = milli < 0n;
  const abs = negative ? -milli : milli;
  const whole = abs / 1000n;
  const frac = (abs % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  const body = frac.length > 0 ? `${whole}.${frac}` : `${whole}`;
  if (milli === 0n) return "0%";
  return `${negative ? "−" : "+"}${body}%`;
}

export function formatUsd(baseUnits) {
  const negative = baseUnits < 0n;
  const value = negative ? -baseUnits : baseUnits;
  const whole = value / 1_000_000n;
  let frac = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = frac.length > 0 ? `${grouped}.${frac}` : grouped;
  return `${negative ? "-" : ""}$${body}`;
}
