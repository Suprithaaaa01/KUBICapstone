// Runs the whole walkthrough on a local Anvil chain, with a mock USDC placed at the Arc USDC address.
// Skipped when Anvil is not installed.
import { execFileSync, spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { createPublicClient, createWalletClient, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import contracts from "../lib/contracts.json" with { type: "json" };
import mockOut from "../../contracts/out/MockUSDC.sol/MockUSDC.json" with { type: "json" };
import { walkthrough } from "./arc-lifecycle.mjs";

const PORT = 8546;
const rpc = `http://127.0.0.1:${PORT}`;
const USDC = "0x3600000000000000000000000000000000000000";
const anvil = [path.join(homedir(), ".foundry", "bin", "anvil"), "anvil"].find((command) => {
  try {
    execFileSync(command, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});

test("the Arc walkthrough passes on a local chain", { skip: !anvil }, async () => {
  const node = spawn(anvil, ["--port", String(PORT), "--silent"], { stdio: "ignore", windowsHide: true });
  try {
    const call = async (method, params) =>
      (await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
    for (let i = 0; i < 40 && !(await call("eth_chainId", []).catch(() => null)); i += 1) await new Promise((r) => setTimeout(r, 250));
    await call("anvil_setCode", [USDC, mockOut.deployedBytecode.object]);

    const farmerKey = generatePrivateKey();
    const farmer = privateKeyToAccount(farmerKey);
    await call("anvil_setBalance", [farmer.address, "0xde0b6b3a7640000"]);
    const chain = { id: 31337, name: "local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } };
    const minter = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
    await call("anvil_setBalance", [minter.address, "0xde0b6b3a7640000"]);
    const hash = await createWalletClient({ account: minter, chain, transport: http(rpc) }).writeContract({
      address: USDC,
      abi: contracts.usdc.abi,
      functionName: "mint",
      args: [farmer.address, 20_000_000n],
    });
    await createPublicClient({ chain, transport: http(rpc) }).waitForTransactionReceipt({ hash });

    const lines = [];
    const result = await walkthrough({ chainId: 31337, name: "local", rpc, explorer: "http://explorer.test", usdc: USDC, farmerKey, log: (line) => lines.push(line), onNewLender: (address) => call("anvil_setBalance", [address, "0xde0b6b3a7640000"]) });
    assert.ok(result.loan);
    assert.ok(lines.some((line) => line.includes("A repeated receipt id is rejected")));
  } finally {
    node.kill();
  }
});
