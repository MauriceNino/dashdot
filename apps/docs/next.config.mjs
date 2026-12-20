import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ['takumi-js'],

  output: 'export',
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  // Otherwise, `next dev` writes instructions for AI agents into AGENTS.md
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default withMDX(config);
