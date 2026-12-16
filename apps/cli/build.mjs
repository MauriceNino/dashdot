import { build, context } from 'esbuild';

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  sourcemap: true,
  // Some bundled dependencies are CommonJS and call `require()` for Node
  // built-ins, which does not exist in an ES module.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
};

if (process.argv.includes('--watch')) {
  // Rebuilds on every change, so `yarn cli` always runs the latest sources
  const ctx = await context({
    ...options,
    logLevel: 'info',
  });
  await ctx.watch();
} else {
  await build(options);
}
