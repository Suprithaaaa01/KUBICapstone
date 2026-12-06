export type Terms = {
  unit: bigint;
  firstTarget: bigint;
  secondTarget: bigint;
  firstCapPerUnit: bigint;
  secondCapPerUnit: bigint;
};

export type Split = {
  due: bigint;
  firstCap: bigint;
  secondCap: bigint;
  firstPool: bigint;
  secondPool: bigint;
  surplus: bigint;
  firstPerUnit: bigint;
  secondPerUnit: bigint;
  firstDust: bigint;
  secondDust: bigint;
  stillOwed: bigint;
};

export function termsFromPrincipalDollars(principalDollars: number): Terms;
export function dollarsToBase(dollars: number): bigint;
export function repaymentDue(terms: Terms): bigint;
export function splitCollected(terms: Terms, collected: bigint): Split;
export function holderPayout(units: bigint, perUnit: bigint): bigint;
export function formatReturn(perUnit: bigint): string;
export function formatUsd(baseUnits: bigint): string;
