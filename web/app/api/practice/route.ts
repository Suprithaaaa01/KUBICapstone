import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = path.resolve(process.cwd(), "..");

let inflight: Promise<{ usdc: string; loan: string; id: number }> | null = null;

async function openLoan() {
  const { stdout } = await execFileAsync(process.execPath, [path.join(root, "scripts", "chain.mjs")], {
    cwd: root,
    timeout: 120_000,
    windowsHide: true,
  });
  const line = stdout
    .trim()
    .split("\n")
    .find((entry) => entry.startsWith("{"));
  if (!line) throw new Error("The loan deployed, but the website did not receive its address.");
  return JSON.parse(line) as { usdc: string; loan: string; id: number };
}

export async function POST() {
  // This starts processes on the host. It is for local use only.
  if (process.env.VERCEL) return new Response(null, { status: 404 });
  try {
    inflight ??= openLoan().finally(() => {
      inflight = null;
    });
    return Response.json(await inflight);
  } catch (error) {
    const detail = (error as { stderr?: string }).stderr?.trim();
    const message = detail || (error instanceof Error ? error.message : "The practice chain could not start.");
    return Response.json({ error: message }, { status: 500 });
  }
}
