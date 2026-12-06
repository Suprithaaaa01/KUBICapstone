import assert from "node:assert/strict";
import test from "node:test";
import {
  dollarsToBase,
  formatReturn,
  formatUsd,
  holderPayout,
  repaymentDue,
  splitCollected,
  termsFromPrincipalDollars,
} from "./waterfall.mjs";

const story = termsFromPrincipalDollars(100_000);

test("the $100,000 loan is 800 paid-first units and 200 paid-second units", () => {
  assert.equal(story.firstTarget, 800n);
  assert.equal(story.secondTarget, 200n);
  assert.equal(story.unit, 100_000_000n);
  assert.equal(repaymentDue(story), dollarsToBase(108_000));
});

test("$90,000 collected pays $105 and $30 and leaves $18,000 owed", () => {
  const result = splitCollected(story, dollarsToBase(90_000));
  assert.equal(result.firstPerUnit, dollarsToBase(105));
  assert.equal(result.secondPerUnit, dollarsToBase(30));
  assert.equal(result.firstPool, dollarsToBase(84_000));
  assert.equal(result.secondPool, dollarsToBase(6_000));
  assert.equal(result.stillOwed, dollarsToBase(18_000));
  assert.equal(result.due, dollarsToBase(108_000));
  assert.equal(result.surplus, 0n);
  assert.equal(result.firstDust, 0n);
  assert.equal(result.secondDust, 0n);
});

test("a full harvest pays each group its cap and clears the debt", () => {
  const result = splitCollected(story, dollarsToBase(108_000));
  assert.equal(result.firstPerUnit, dollarsToBase(105));
  assert.equal(result.secondPerUnit, dollarsToBase(120));
  assert.equal(result.stillOwed, 0n);
  assert.equal(result.surplus, 0n);
});

test("extra money above the agreement is surplus, not a higher investor payout", () => {
  const result = splitCollected(story, dollarsToBase(120_000));
  assert.equal(result.firstPerUnit, dollarsToBase(105));
  assert.equal(result.secondPerUnit, dollarsToBase(120));
  assert.equal(result.surplus, dollarsToBase(12_000));
  assert.equal(result.stillOwed, 0n);
});

test("paid-second receives nothing until paid-first is filled to $105", () => {
  const atCap = splitCollected(story, dollarsToBase(84_000));
  assert.equal(atCap.firstPerUnit, dollarsToBase(105));
  assert.equal(atCap.secondPerUnit, 0n);
  assert.equal(atCap.stillOwed, dollarsToBase(24_000));

  const oneShort = splitCollected(story, dollarsToBase(83_999));
  assert.equal(oneShort.secondPerUnit, 0n);
  assert.ok(oneShort.firstPerUnit < dollarsToBase(105));
});

test("a $50,000 harvest pays $62.50 to paid-first and nothing to paid-second", () => {
  const result = splitCollected(story, dollarsToBase(50_000));
  assert.equal(result.firstPerUnit, dollarsToBase(62) + 500_000n);
  assert.equal(formatUsd(result.firstPerUnit), "$62.5");
  assert.equal(result.secondPerUnit, 0n);
  assert.equal(result.stillOwed, dollarsToBase(58_000));
});

test("one investor's payout is their unit count times the per-unit amount", () => {
  const result = splitCollected(story, dollarsToBase(90_000));
  assert.equal(holderPayout(3n, result.firstPerUnit), dollarsToBase(315));
  assert.equal(holderPayout(1n, result.secondPerUnit), dollarsToBase(30));
});

test("paying 90% of any allowed loan still leaves the second group at $30", () => {
  for (const principal of [500, 2_500, 100_000]) {
    const terms = termsFromPrincipalDollars(principal);
    const result = splitCollected(terms, dollarsToBase(Math.round(principal * 0.9)));
    assert.equal(result.firstPerUnit, dollarsToBase(105));
    assert.equal(result.secondPerUnit, dollarsToBase(30));
    assert.equal(result.stillOwed, dollarsToBase(Math.round(principal * 0.18)));
  }
});

test("the research settlement table, including $100,000 and $70,000", () => {
  const rows = [
    [108_000, 105, 120, "+5%", "+20%"],
    [104_000, 105, 100, "+5%", "0%"],
    [100_000, 105, 80, "+5%", "−20%"],
    [90_000, 105, 30, "+5%", "−70%"],
    [84_000, 105, 0, "+5%", "−100%"],
    [80_000, 100, 0, "0%", "−100%"],
    [70_000, 87.5, 0, "−12.5%", "−100%"],
    [0, 0, 0, "−100%", "−100%"],
  ];
  for (const [collected, senior, junior, seniorReturn, juniorReturn] of rows) {
    const result = splitCollected(story, dollarsToBase(collected));
    const seniorBase = senior === 87.5 ? dollarsToBase(87) + 500_000n : dollarsToBase(senior);
    const juniorBase = dollarsToBase(junior);
    assert.equal(result.firstPerUnit, seniorBase);
    assert.equal(result.secondPerUnit, juniorBase);
    assert.equal(formatReturn(result.firstPerUnit), seniorReturn);
    assert.equal(formatReturn(result.secondPerUnit), juniorReturn);
    assert.equal(holderPayout(10n, result.firstPerUnit), seniorBase * 10n);
    assert.equal(holderPayout(5n, result.secondPerUnit), juniorBase * 5n);
  }
});

test("a price-and-yield stress payment of $79,500 pays senior $99.375", () => {
  const result = splitCollected(story, dollarsToBase(79_500));
  assert.equal(result.firstPerUnit, 99_375_000n);
  assert.equal(formatUsd(result.firstPerUnit), "$99.375");
  assert.equal(result.secondPerUnit, 0n);
  assert.equal(formatReturn(result.firstPerUnit), "−0.625%");
});

test("$60,000 then $30,000 matches one $90,000 collection", () => {
  const one = splitCollected(story, dollarsToBase(90_000));
  const split = splitCollected(story, dollarsToBase(60_000) + dollarsToBase(30_000));
  assert.deepEqual(split, one);
});

test("amounts that are not multiples of $500 are rejected", () => {
  assert.throws(() => termsFromPrincipalDollars(100_100));
  assert.throws(() => termsFromPrincipalDollars(100));
});
