export type Stress = { label: string; receipts: number; cash: number };

export function stressCase(baseReceipts: number, baseCash: number, mode: string): Stress;
export function coverageLabel(cash: number, due: number): string;
export function postReceipt(input: {
  due: number;
  acceptedSoFar: number;
  amount: number;
  paymentId: string;
  usedIds: string[];
}): { error: string } | { id: string; amount: number; accepted: number; returned: number };
export function reconcile(input: {
  filledFirst: number;
  filledSecond: number;
  released: boolean;
  cancelled: boolean;
  receipts: { amount: number; accepted: number; returned: number }[];
  closed: boolean;
}): {
  deposits: number;
  disbursed: number;
  refunded: number;
  heldDeposits: number;
  gross: number;
  returned: number;
  accepted: number;
  distributed: number;
  heldCollections: number;
  depositsBalance: boolean;
  collectionsBalance: boolean;
};
