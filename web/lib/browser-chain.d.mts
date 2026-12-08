export type BrowserChain = {
  request(args: { method: string; params?: unknown }): Promise<any>;
  deployment: { usdc: `0x${string}`; loan: `0x${string}`; id: bigint };
};

export function createBrowserChain(): Promise<BrowserChain>;
