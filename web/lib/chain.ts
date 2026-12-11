import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  keccak256,
  toBytes,
  maxUint256,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const anvil = defineChain({
  id: 31337,
  name: "Practice chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

const loanAbi = [
  {
    type: "function",
    name: "fund",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "paidFirst", type: "bool" },
      { name: "units", type: "uint256" },
      { name: "source", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "cancel",
    stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "refund",
    stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "repay",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "paymentId", type: "bytes32" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "settle",
    stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "preview",
    stateMutability: "view",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "collected", type: "uint256" },
    ],
    outputs: [
      { name: "firstPerUnit", type: "uint256" },
      { name: "secondPerUnit", type: "uint256" },
      { name: "firstPool", type: "uint256" },
      { name: "secondPool", type: "uint256" },
      { name: "surplus", type: "uint256" },
      { name: "stillOwed", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "state",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      { name: "phase", type: "uint8" },
      { name: "firstFilled", type: "uint256" },
      { name: "secondFilled", type: "uint256" },
      { name: "repaid", type: "uint256" },
      { name: "firstPool", type: "uint256" },
      { name: "secondPool", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "displayStatus",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "books",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      { name: "deposited", type: "uint256" },
      { name: "disbursed", type: "uint256" },
      { name: "refunded", type: "uint256" },
      { name: "depositsStillHeld", type: "uint256" },
      { name: "grossCollected", type: "uint256" },
      { name: "accepted", type: "uint256" },
      { name: "returnedExcess", type: "uint256" },
      { name: "claimed", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "terms",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      { name: "farmer", type: "address" },
      { name: "asset", type: "address" },
      { name: "unit", type: "uint256" },
      { name: "firstTarget", type: "uint256" },
      { name: "secondTarget", type: "uint256" },
      { name: "firstCapPerUnit", type: "uint256" },
      { name: "secondCapPerUnit", type: "uint256" },
      { name: "fundBy", type: "uint64" },
      { name: "dueAt", type: "uint64" },
      { name: "termsHash", type: "bytes32" },
      { name: "purpose", type: "string" },
    ],
  },
  {
    type: "function",
    name: "firstUnitsOf",
    stateMutability: "view",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "who", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "secondUnitsOf",
    stateMutability: "view",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "who", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "paidOut",
    stateMutability: "view",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "who", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "event",
    name: "Repaid",
    inputs: [
      { name: "id", type: "uint256", indexed: true },
      { name: "from", type: "address", indexed: true },
      { name: "paymentId", type: "bytes32", indexed: true },
      { name: "accepted", type: "uint256", indexed: false },
      { name: "returnedToPayer", type: "uint256", indexed: false },
      { name: "totalAccepted", type: "uint256", indexed: false },
    ],
  },
] as const;

const repaidEvent = {
  type: "event",
  name: "Repaid",
  inputs: [
    { name: "id", type: "uint256", indexed: true },
    { name: "from", type: "address", indexed: true },
    { name: "paymentId", type: "bytes32", indexed: true },
    { name: "accepted", type: "uint256", indexed: false },
    { name: "returnedToPayer", type: "uint256", indexed: false },
    { name: "totalAccepted", type: "uint256", indexed: false },
  ],
} as const;

const usdcAbi = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export const farmer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
export const investor = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
export const community = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
export const platform = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");

type Deployment = { usdc: Address; loan: Address; id: bigint };

export type ChainReceipt = { id: string; amount: number; accepted: number; returned: number };

export type LoanView = {
  loan: Address;
  phase: number;
  status: number;
  firstFilled: number;
  secondFilled: number;
  yourFirst: number;
  yourSecond: number;
  repaid: bigint;
  fundBy: bigint;
  dueAt: bigint;
  timestamp: bigint;
  farmerCash: bigint;
  deposits: number;
  disbursed: number;
  refunded: number;
  heldDeposits: number;
  gross: number;
  accepted: number;
  returned: number;
  claimed: number;
  receipts: ChainReceipt[];
};

function endpoint() {
  if (typeof window === "undefined") return "http://127.0.0.1:8545";
  return `${window.location.origin}/rpc`;
}

// The hosted site has no server chain, so each visitor gets one in their browser. See next.config.mjs.
const inBrowser = process.env.NEXT_PUBLIC_BROWSER_CHAIN === "1";

let browserChain: Promise<import("./browser-chain.mjs").BrowserChain> | null = null;

function newBrowserChain() {
  browserChain = import("./browser-chain.mjs").then((module) => module.createBrowserChain());
  return browserChain;
}

function browser() {
  return browserChain ?? newBrowserChain();
}

function clients() {
  const transport = inBrowser
    ? custom({ request: async (args) => (await browser()).request(args) }, { retryCount: 0 })
    : http(endpoint());
  return {
    publicClient: createPublicClient({ chain: anvil, transport }),
    // The browser chain does not check signatures, so it takes the address only.
    wallet: (account: typeof investor) =>
      createWalletClient({ account: inBrowser ? account.address : account, chain: anvil, transport }),
  };
}

async function deployment(): Promise<Deployment> {
  if (inBrowser) return (await browser()).deployment;
  const response = await fetch("/addresses.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Run npm run chain in the web folder so the website has a loan address.");
  const body = (await response.json()) as { usdc: Address; loan: Address; id: number };
  return { usdc: body.usdc, loan: body.loan, id: BigInt(body.id) };
}

function dollars(base: bigint) {
  return Number(base / 1_000_000n);
}

function labelKey(loan: Address, paymentId: Hex) {
  return `kubi-payment:${loan}:${paymentId}`;
}

function rememberLabel(loan: Address, paymentId: Hex, label: string) {
  localStorage.setItem(labelKey(loan, paymentId), label);
}

function recallLabel(loan: Address, paymentId: Hex) {
  return localStorage.getItem(labelKey(loan, paymentId)) ?? `${paymentId.slice(0, 10)}…`;
}

export function explainChainError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("DuplicatePayment")) return "That payment id was already used. A duplicate receipt cannot pay twice.";
  if (message.includes("TooManyUnits")) return "That class does not have room for that many units.";
  if (message.includes("WrongPhase")) return "The investment is not at the stage that action needs.";
  if (message.includes("FundingClosed") || message.includes("DeadlinePending")) return "The funding deadline is in the way of that action.";
  if (message.includes("SettleNotAllowed")) return "Only the farmer can close the investment before the due date.";
  if (message.includes("practice chain") || message.includes("Failed to fetch") || message.includes("HTTP request failed")) {
    return "The practice chain is not running. In Terminal, run npm run chain in the web folder and refresh this page.";
  }
  const first = message.split("\n")[0];
  return first.length > 240 ? `${first.slice(0, 240)}…` : first;
}

async function send(
  account: typeof investor,
  token: Address | null,
  loan: Address,
  functionName: "fund" | "cancel" | "refund" | "repay" | "settle" | "claim",
  args: readonly unknown[],
) {
  const { publicClient, wallet } = clients();
  const writer = wallet(account);
  if (token && (functionName === "fund" || functionName === "repay")) {
    const needed = functionName === "fund" ? (args[2] as bigint) * 100_000_000n : (args[2] as bigint);
    const allowance = await publicClient.readContract({
      address: token,
      abi: usdcAbi,
      functionName: "allowance",
      args: [account.address, loan],
    });
    if (allowance < needed) {
      const approval = await writer.writeContract({
        address: token,
        abi: usdcAbi,
        functionName: "approve",
        args: [loan, maxUint256],
      });
      await publicClient.waitForTransactionReceipt({ hash: approval });
    }
  }
  const hash = await writer.writeContract({
    address: loan,
    abi: loanAbi,
    functionName,
    args: args as never,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function readLoan(): Promise<LoanView | null> {
  try {
    const place = await deployment();
    const { publicClient } = clients();
    const id = place.id;
    const [phase, firstFilled, secondFilled, repaid] = await publicClient.readContract({
      address: place.loan,
      abi: loanAbi,
      functionName: "state",
      args: [id],
    });
    const status = await publicClient.readContract({
      address: place.loan,
      abi: loanAbi,
      functionName: "displayStatus",
      args: [id],
    });
    const [yourFirst, yourSecond, terms, book, farmerCash, block, logs] = await Promise.all([
      publicClient.readContract({
        address: place.loan,
        abi: loanAbi,
        functionName: "firstUnitsOf",
        args: [id, investor.address],
      }),
      publicClient.readContract({
        address: place.loan,
        abi: loanAbi,
        functionName: "secondUnitsOf",
        args: [id, investor.address],
      }),
      publicClient.readContract({
        address: place.loan,
        abi: loanAbi,
        functionName: "terms",
        args: [id],
      }),
      publicClient.readContract({
        address: place.loan,
        abi: loanAbi,
        functionName: "books",
        args: [id],
      }),
      publicClient.readContract({
        address: place.usdc,
        abi: usdcAbi,
        functionName: "balanceOf",
        args: [farmer.address],
      }),
      publicClient.getBlock(),
      publicClient.getLogs({
        address: place.loan,
        event: repaidEvent,
        args: { id },
        fromBlock: 0n,
      }),
    ]);
    return {
      loan: place.loan,
      phase: Number(phase),
      status: Number(status),
      firstFilled: Number(firstFilled),
      secondFilled: Number(secondFilled),
      yourFirst: Number(yourFirst),
      yourSecond: Number(yourSecond),
      repaid,
      fundBy: terms[7],
      dueAt: terms[8],
      timestamp: block.timestamp,
      farmerCash,
      deposits: dollars(book[0]),
      disbursed: dollars(book[1]),
      refunded: dollars(book[2]),
      heldDeposits: dollars(book[3]),
      gross: dollars(book[4]),
      accepted: dollars(book[5]),
      returned: dollars(book[6]),
      claimed: dollars(book[7]),
      receipts: logs.map((log) => {
        const accepted = dollars(log.args.accepted ?? 0n);
        const returned = dollars(log.args.returnedToPayer ?? 0n);
        return {
          id: recallLabel(place.loan, log.args.paymentId ?? "0x"),
          amount: accepted + returned,
          accepted,
          returned,
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function startFreshLoan() {
  if (inBrowser) {
    await newBrowserChain();
    return;
  }
  const response = await fetch("/api/practice", { method: "POST" });
  const body = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(body.error || "The practice chain could not start.");
}

export async function fundUnits(paidFirst: boolean, units: number, source: string) {
  const place = await deployment();
  return send(investor, place.usdc, place.loan, "fund", [place.id, paidFirst, BigInt(units), source]);
}

export async function fillRemaining() {
  const place = await deployment();
  const view = await readLoan();
  if (!view) throw new Error("The practice chain is not running.");
  const firstLeft = 800 - view.firstFilled;
  const secondLeft = 200 - view.secondFilled;
  if (firstLeft > 0) await send(community, place.usdc, place.loan, "fund", [place.id, true, BigInt(firstLeft), "local"]);
  if (secondLeft > 0) await send(community, place.usdc, place.loan, "fund", [place.id, false, BigInt(secondLeft), "local"]);
}

async function rpc(method: string, params: unknown[]) {
  if (inBrowser) {
    await (await browser()).request({ method, params });
    return;
  }
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error("The practice chain is not running.");
}

export async function passFundingDeadline() {
  const place = await deployment();
  const view = await readLoan();
  if (!view) throw new Error("The practice chain is not running.");
  if (view.timestamp < view.fundBy) {
    await rpc("evm_setNextBlockTimestamp", [Number(view.fundBy + 1n)]);
    await rpc("evm_mine", []);
  }
  if (view.phase === 0) await send(investor, null, place.loan, "cancel", [place.id]);
  const after = await readLoan();
  if (!after) return;
  const { publicClient } = clients();
  for (const account of [investor, community]) {
    const [first, second, already] = await Promise.all([
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "firstUnitsOf", args: [place.id, account.address] }),
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "secondUnitsOf", args: [place.id, account.address] }),
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "paidOut", args: [place.id, account.address] }),
    ]);
    if (!already && first + second > 0n) await send(account, null, place.loan, "refund", [place.id]);
  }
}

export async function markDueDate() {
  const view = await readLoan();
  if (!view) throw new Error("The practice chain is not running.");
  if (view.timestamp <= view.dueAt) {
    await rpc("evm_setNextBlockTimestamp", [Number(view.dueAt + 1n)]);
    await rpc("evm_mine", []);
  }
}

export async function recordReceipt(amountDollars: number, label: string) {
  const place = await deployment();
  const paymentId = keccak256(toBytes(label));
  rememberLabel(place.loan, paymentId, label);
  return send(platform, place.usdc, place.loan, "repay", [place.id, paymentId, BigInt(amountDollars) * 1_000_000n]);
}

export async function closeAndPay() {
  const place = await deployment();
  const view = await readLoan();
  if (!view) throw new Error("The practice chain is not running.");
  if (view.phase === 1) await send(farmer, null, place.loan, "settle", [place.id]);
  const { publicClient } = clients();
  for (const account of [investor, community]) {
    const [first, second, already] = await Promise.all([
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "firstUnitsOf", args: [place.id, account.address] }),
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "secondUnitsOf", args: [place.id, account.address] }),
      publicClient.readContract({ address: place.loan, abi: loanAbi, functionName: "paidOut", args: [place.id, account.address] }),
    ]);
    if (!already && first + second > 0n) await send(account, null, place.loan, "claim", [place.id]);
  }
}
