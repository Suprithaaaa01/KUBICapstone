// Copies the compiled contracts into the website. The hosted demo has no Foundry.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(name) {
  const file = path.join(root, "contracts", "out", `${name}.sol`, `${name}.json`);
  const { abi, bytecode } = JSON.parse(readFileSync(file, "utf8"));
  return { abi, bytecode: bytecode.object };
}

export function writeContractsJson() {
  const body = { usdc: read("MockUSDC"), loan: read("HarvestLoan") };
  writeFileSync(path.join(root, "web", "lib", "contracts.json"), JSON.stringify(body) + "\n");
}
