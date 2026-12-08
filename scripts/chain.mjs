// Starts the practice chain if needed, deploys the demo loan, and writes the address file the website reads.
// Needs Node 18 or newer and Foundry (anvil, forge). No bash or python.
import { execFile, spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { writeContractsJson } from "./contracts-json.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC = "http://127.0.0.1:8545";
// Public Anvil account 0. Play money only.
const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

async function findTool(name) {
  const ext = process.platform === "win32" ? ".exe" : "";
  const local = path.join(homedir(), ".foundry", "bin", name + ext);
  for (const command of [name, local]) {
    try {
      await run(command, ["--version"]);
      return command;
    } catch {
      // Try the next place.
    }
  }
  throw new Error(`${name} was not found. Install Foundry from https://getfoundry.sh and try again.`);
}

async function chainIsUp() {
  try {
    const response = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: AbortSignal.timeout(2000),
    });
    return (await response.json()).result === "0x7a69";
  } catch {
    return false;
  }
}

async function ensureChain() {
  if (await chainIsUp()) return;
  const anvil = await findTool("anvil");
  const log = openSync(path.join(root, ".anvil.log"), "w");
  const child = spawn(anvil, ["--host", "127.0.0.1", "--port", "8545"], {
    detached: true,
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  child.unref();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await chainIsUp()) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("The practice chain did not start. See .anvil.log in the project folder.");
}

async function deploy() {
  const contracts = path.join(root, "contracts");
  if (!existsSync(path.join(contracts, "lib", "forge-std"))) {
    throw new Error("forge-std is missing. Run: cd contracts && forge install foundry-rs/forge-std");
  }
  const forge = await findTool("forge");
  const { stdout } = await run(
    forge,
    ["script", "script/DeployDemo.s.sol", "--rpc-url", RPC, "--private-key", KEY, "--broadcast"],
    { cwd: contracts, maxBuffer: 10 * 1024 * 1024 },
  );
  const found = {};
  for (const match of stdout.matchAll(/^\s*(USDC|LOAN|ID)\s+(\S+)\s*$/gm)) found[match[1]] = match[2];
  for (const label of ["USDC", "LOAN", "ID"]) {
    if (!found[label]) throw new Error(`The deploy output has no ${label} line.`);
  }
  return { usdc: found.USDC, loan: found.LOAN, id: Number(found.ID) };
}

try {
  await ensureChain();
  const payload = await deploy();
  writeContractsJson();
  await mkdir(path.join(root, "web", "public"), { recursive: true });
  await writeFile(path.join(root, "web", "public", "addresses.json"), JSON.stringify(payload, null, 2) + "\n");
  // The website reads this last line.
  console.log(JSON.stringify(payload));
} catch (error) {
  console.error(error.stderr?.trim() || error.message);
  process.exit(1);
}
