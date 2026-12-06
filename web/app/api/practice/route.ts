import { execFile, spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = path.resolve(process.cwd(), "..");
const foundry = path.join(homedir(), ".foundry", "bin");

let inflight: Promise<{ usdc: string; loan: string; id: number }> | null = null;

async function chainIsUp() {
  try {
    const response = await fetch("http://127.0.0.1:8545", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
    });
    const body = (await response.json()) as { result?: string };
    return body.result === "0x7a69";
  } catch {
    return false;
  }
}

function startAnvil() {
  const child = spawn(path.join(foundry, "anvil"), ["--host", "127.0.0.1", "--port", "8545"], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

async function waitForChain() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await chainIsUp()) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("The practice chain did not start. Foundry needs to be installed on this computer.");
}

async function openLoan() {
  if (!(await chainIsUp())) {
    startAnvil();
    await waitForChain();
  }
  const { stdout } = await execFileAsync("bash", [path.join(root, "scripts", "chain.sh")], {
    cwd: root,
    timeout: 120_000,
    env: { ...process.env, PATH: `${foundry}:${process.env.PATH ?? ""}` },
  });
  const line = stdout
    .trim()
    .split("\n")
    .find((entry) => entry.startsWith("{"));
  if (!line) throw new Error("The loan deployed, but the website did not receive its address.");
  return JSON.parse(line) as { usdc: string; loan: string; id: number };
}

export async function POST() {
  try {
    inflight ??= openLoan().finally(() => {
      inflight = null;
    });
    return Response.json(await inflight);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The practice chain could not start.";
    return Response.json({ error: message }, { status: 500 });
  }
}
