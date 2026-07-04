import { build } from 'esbuild';

// Bundles the action entrypoint into a single dist/index.js.
//
// Format is ESM because @actions/core and @actions/github are published as
// ESM-only packages (no CommonJS "require" export condition), so esbuild
// can only resolve them when it's itself building in ESM mode.
//
// That leaves one wrinkle: some transitive dependencies (e.g. the `tunnel`
// package pulled in by the GitHub API client's proxy support) are plain
// CommonJS and call require('net'), require('tls'), etc. for Node builtins.
// A bundled ESM file has no ambient `require`, so esbuild inserts its own
// require shim that only works if `require` already exists in scope. The
// banner below defines a real one (via node:module's createRequire) before
// any bundled code runs, so those builtin requires resolve correctly.
await build({
  entryPoints: ['src/index.js'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  banner: {
    js:
      "import { createRequire as __ccsCreateRequire } from 'node:module';\n" +
      'const require = __ccsCreateRequire(import.meta.url);',
  },
});
