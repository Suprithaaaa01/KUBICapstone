import assert from "node:assert/strict";
import test from "node:test";
import { createPublicClient, createWalletClient, custom, keccak256, maxUint256, toBytes } from "viem";
import { createBrowserChain } from "./browser-chain.mjs";
import contracts from "./contracts.json" with { type: "json" };

const farmer = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const lender = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const chain = { id: 31337, name: "test", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [""] } } };

async function setup() {
  const node = await createBrowserChain();
  const transport = custom(node, { retryCount: 0 });
  const reader = createPublicClient({ chain, transport, pollingInterval: 10 });
  const { usdc, loan, id } = node.deployment;
  const send = async (account, address, abi, functionName, args) => {
    const hash = await createWalletClient({ account, chain, transport }).writeContract({ address, abi, functionName, args });
    await reader.waitForTransactionReceipt({ hash });
  };
  const loanCall = (account, functionName, args) => send(account, loan, contracts.loan.abi, functionName, args);
  const read = (functionName) => reader.readContract({ address: loan, abi: contracts.loan.abi, functionName, args: [id] });
  await send(lender, usdc, contracts.usdc.abi, "approve", [loan, maxUint256]);
  return { node, reader, id, loan, loanCall, read };
}

test("the $90,000 harvest pays out through the real contract", async () => {
  const { reader, id, loan, loanCall, read } = await setup();
  await loanCall(lender, "fund", [id, true, 800n, "local"]);
  await loanCall(lender, "fund", [id, false, 200n, "local"]);
  await loanCall(lender, "repay", [id, keccak256(toBytes("harvest-1")), 60_000_000_000n]);
  await assert.rejects(loanCall(lender, "repay", [id, keccak256(toBytes("harvest-1")), 1_000_000n]), /DuplicatePayment/);
  await loanCall(lender, "repay", [id, keccak256(toBytes("harvest-2")), 30_000_000_000n]);
  const event = contracts.loan.abi.find((item) => item.type === "event" && item.name === "Repaid");
  const paid = await reader.getLogs({ address: loan, event, args: { id }, fromBlock: 0n });
  assert.equal(paid.length, 2);
  await loanCall(farmer, "settle", [id]);
  await loanCall(lender, "claim", [id]);
  const books = await read("books");
  assert.equal(books[5], 90_000_000_000n); // accepted
  assert.equal(books[7], 90_000_000_000n); // claimed
});

test("reads that overlap a write do not undo it", async () => {
  const { id, loanCall, read } = await setup();
  await Promise.all([read("state"), loanCall(lender, "fund", [id, true, 5n, "local"]), read("state"), read("books")]);
  assert.equal((await read("state"))[1], 5n);
});

test("the clock can pass the funding deadline for a refund", async () => {
  const { node, reader, id, loanCall, read } = await setup();
  await loanCall(lender, "fund", [id, true, 5n, "local"]);
  const fundBy = (await read("terms"))[7];
  await node.request({ method: "evm_setNextBlockTimestamp", params: [Number(fundBy + 1n)] });
  await node.request({ method: "evm_mine", params: [] });
  assert.ok((await reader.getBlock()).timestamp > fundBy);
  await loanCall(lender, "cancel", [id]);
  await loanCall(lender, "refund", [id]);
  assert.equal((await read("books"))[2], 500_000_000n); // refunded
});
