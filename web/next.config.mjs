/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Vercel has no Anvil, so a Vercel build runs the demo chain in the browser.
  env: { NEXT_PUBLIC_BROWSER_CHAIN: process.env.VERCEL || process.env.BROWSER_CHAIN ? "1" : "" },
};

export default nextConfig;
