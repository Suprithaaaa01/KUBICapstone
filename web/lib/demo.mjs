/** Play-money books for the walkthrough. Same caps as HarvestLoan. */

export function stressCase(baseReceipts, baseCash, mode) {
  if (mode === "late") {
    return {
      label: "Sale delayed past the due date",
      receipts: baseReceipts,
      cash: 0,
    };
  }
  const price = mode === "price" || mode === "both" ? 0.85 : 1;
  const yieldFactor = mode === "yield" || mode === "both" ? 0.85 : 1;
  const receipts = Math.round(baseReceipts * price * yieldFactor);
  return {
    label:
      mode === "base"
        ? "Base case"
        : mode === "price"
          ? "Price down 15%"
          : mode === "yield"
            ? "Yield down 15%"
            : "Price and yield both down 15%",
    receipts,
    cash: baseCash - (baseReceipts - receipts),
  };
}

export function coverageLabel(cash, due) {
  if (due <= 0) return "n/a";
  const ratio = cash / due;
  const rounded = Math.round(ratio * 100) / 100;
  return `${rounded.toFixed(2)}×`;
}

export function postReceipt({ due, acceptedSoFar, amount, paymentId, usedIds }) {
  const id = paymentId.trim();
  if (!id) return { error: "Every receipt needs its own payment id." };
  if (usedIds.includes(id)) return { error: "That payment id was already used. A duplicate receipt cannot pay twice." };
  if (!Number.isInteger(amount) || amount <= 0) return { error: "Enter the receipt in whole dollars." };
  const room = Math.max(0, due - acceptedSoFar);
  const accepted = Math.min(amount, room);
  const returned = amount - accepted;
  return { id, amount, accepted, returned };
}

export function reconcile({ filledFirst, filledSecond, released, cancelled, receipts, closed }) {
  const deposits = (filledFirst + filledSecond) * 100;
  const disbursed = released ? 100_000 : 0;
  const refunded = cancelled ? deposits : 0;
  const heldDeposits = deposits - disbursed - refunded;
  const gross = receipts.reduce((sum, receipt) => sum + receipt.amount, 0);
  const returned = receipts.reduce((sum, receipt) => sum + receipt.returned, 0);
  const accepted = receipts.reduce((sum, receipt) => sum + receipt.accepted, 0);
  const distributed = closed ? accepted : 0;
  const heldCollections = accepted - distributed;
  return {
    deposits,
    disbursed,
    refunded,
    heldDeposits,
    gross,
    returned,
    accepted,
    distributed,
    heldCollections,
    depositsBalance: deposits === disbursed + refunded + heldDeposits,
    collectionsBalance: gross === distributed + returned + heldCollections,
  };
}
