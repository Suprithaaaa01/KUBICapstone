// Arc testnet only. Usage:
//   npm run arc -- wallet   makes a throwaway test key and prints its address
//   npm run arc             runs one whole loan on Arc testnet
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { walkthrough } from "./arc-lifecycle.mjs";

const ARC_TESTNET = {
  chainId: 5042002,
  name: "Arc Testnet",
  rpc: "https://rpc.testnet.arc.io",
  explorer: "https://explorer.testnet.arc.io",
  usdc: "0x3600000000000000000000000000000000000000",
};
// The key is a test key only. It stays in this file, outside the project folder.
const KEY_FILE = path.join(homedir(), ".arc-testnet-key");

function readKey() {
  const key = (process.env.ARC_FARMER_KEY ?? (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, "utf8") : "")).trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  return key;
}

try {
  if (process.argv[2] === "wallet") {
    if (!existsSync(KEY_FILE)) {
      writeFileSync(KEY_FILE, generatePrivateKey() + "\n", { mode: 0o600 });
      chmodSync(KEY_FILE, 0o600);
    }
    const key = readKey();
    if (!key) throw new Error(`${KEY_FILE} does not hold a key. Delete it and run this again.`);
    console.log(`Test wallet: ${privateKeyToAccount(key).address}`);
    console.log("Get test USDC for it at https://faucet.circle.com (choose Arc Testnet), then run: npm --prefix web run arc");
  } else {
    const farmerKey = readKey();
    if (!farmerKey) throw new Error("There is no test wallet yet. Run: npm --prefix web run arc -- wallet");
    await walkthrough({ ...ARC_TESTNET, farmerKey });
  }
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exit(1);
}
