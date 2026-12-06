import assert from "node:assert/strict";
import test from "node:test";
import { coverageLabel, postReceipt, reconcile, stressCase } from "./demo.mjs";

test("the report's coverage cases", () => {
  assert.equal(stressCase(200_000, 135_000, "base").cash, 135_000);
  assert.equal(coverageLabel(135_000, 108_000), "1.25×");
  assert.equal(stressCase(200_000, 135_000, "price").cash, 105_000);
  assert.equal(stressCase(200_000, 135_000, "yield").receipts, 170_000);
  const both = stressCase(200_000, 135_000, "both");
  assert.equal(both.receipts, 144_500);
  assert.equal(both.cash, 79_500);
  assert.equal(coverageLabel(79_500, 108_000), "0.74×");
  assert.equal(stressCase(200_000, 135_000, "late").cash, 0);
});

test("two receipts cannot share an id, and cash above $108,000 is returned", () => {
  const first = postReceipt({
    due: 108_000,
    acceptedSoFar: 0,
    amount: 60_000,
    paymentId: "harvest-a",
    usedIds: [],
  });
  assert.equal(first.accepted, 60_000);
  const duplicate = postReceipt({
    due: 108_000,
    acceptedSoFar: 60_000,
    amount: 60_000,
    paymentId: "harvest-a",
    usedIds: ["harvest-a"],
  });
  assert.equal(duplicate.error.includes("already used"), true);
  const extra = postReceipt({
    due: 108_000,
    acceptedSoFar: 108_000,
    amount: 12_000,
    paymentId: "harvest-extra",
    usedIds: ["harvest-a"],
  });
  assert.equal(extra.accepted, 0);
  assert.equal(extra.returned, 12_000);
});

test("the books stay in balance through funding, a shortfall, and close", () => {
  const open = reconcile({
    filledFirst: 800,
    filledSecond: 200,
    released: true,
    cancelled: false,
    receipts: [
      { amount: 60_000, accepted: 60_000, returned: 0 },
      { amount: 30_000, accepted: 30_000, returned: 0 },
    ],
    closed: false,
  });
  assert.equal(open.depositsBalance, true);
  assert.equal(open.collectionsBalance, true);
  assert.equal(open.disbursed, 100_000);
  assert.equal(open.accepted, 90_000);
  assert.equal(open.distributed, 0);
  assert.equal(open.heldCollections, 90_000);

  const closed = reconcile({ ...{
    filledFirst: 800,
    filledSecond: 200,
    released: true,
    cancelled: false,
    receipts: open ? [
      { amount: 60_000, accepted: 60_000, returned: 0 },
      { amount: 30_000, accepted: 30_000, returned: 0 },
    ] : [],
    closed: true,
  }});
  assert.equal(closed.distributed, 90_000);
  assert.equal(closed.heldCollections, 0);
  assert.equal(closed.collectionsBalance, true);
});
