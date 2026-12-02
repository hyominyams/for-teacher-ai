import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
  throw Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required');
}

const stage = path.resolve('.local/build/stage');
const electronAppDir = path.join(stage, 'resources', 'app');
const nextAppDir = path.join(stage, 'app');

await mkdir(stage, { recursive: true });
await rm(electronAppDir, { recursive: true, force: true });
await mkdir(electronAppDir, { recursive: true });

// 1. Copy Electron main process, preloads, splash, and built-in NEIS UI
await cp('desktop/electron', electronAppDir, { recursive: true });

// Preserve every extension asset; only the staged HTML gains the Electron adapter.
const stagedExtension = path.join(electronAppDir, 'extension');
await cp('extension', stagedExtension, { recursive: true });
const popupPath = path.join(stagedExtension, 'popup.html');
const popupHtml = await readFile(popupPath, 'utf8');
const configScript = '<script src="config.js"></script>';
if (!popupHtml.includes(configScript)) throw Error('Extension config script not found');
await writeFile(popupPath, popupHtml.replace(configScript,
  '<script src="../neis-extension-bridge.js"></script>\n    ' + configScript));

// 2. Build standalone Next.js production app bundled INSIDE the Windows installer
if (process.env.SKIP_NEXT_BUILD !== '1') {
  console.log('Building standalone Next.js desktop frontend...');
  const nextBin = path.resolve('node_modules/next/dist/bin/next');
  execFileSync(process.execPath, [nextBin, 'build', '--webpack'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      FORTEACHER_DESKTOP_BUILD: '1',
      NEXT_PUBLIC_FORTEACHER_DESKTOP: '1',
      NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey,
      NEXT_TELEMETRY_DISABLED: '1'
    }
  });
}

const standaloneRoot = path.resolve('.next/standalone');
if (!existsSync(path.join(standaloneRoot, 'server.js'))) {
  throw Error('Next.js standalone build output (.next/standalone/server.js) not found');
}

await rm(nextAppDir, { recursive: true, force: true });
await mkdir(nextAppDir, { recursive: true });
await cp(path.join(standaloneRoot, 'server.js'), path.join(nextAppDir, 'server.js'));
await cp(path.join(standaloneRoot, 'package.json'), path.join(nextAppDir, 'package.json'));
await cp(path.join(standaloneRoot, '.next'), path.join(nextAppDir, '.next'), { recursive: true, dereference: true });
await cp(path.resolve('.next/static'), path.join(nextAppDir, '.next', 'static'), { recursive: true, dereference: true });
await cp(path.resolve('public'), path.join(nextAppDir, 'public'), { recursive: true, dereference: true });

// Copy only runtime node_modules needed by Next.js standalone server (avoids bundling devDependencies)
const runtimePackages = [
  'next',
  'react',
  'react-dom',
  'scheduler',
  'styled-jsx',
  'client-only',
  '@swc/helpers',
  'caniuse-lite',
  'postcss',
  'picocolors',
  'source-map-js',
  'nanoid',
  'lucide-react',
  'clsx',
  'tailwind-merge',
  'class-variance-authority',
  '@supabase/supabase-js',
  '@supabase/auth-js',
  '@supabase/functions-js',
  '@supabase/postgrest-js',
  '@supabase/realtime-js',
  '@supabase/storage-js',
  'next-themes',
  'framer-motion',
  'motion-dom',
  'motion-utils',
  'embla-carousel-react',
  'embla-carousel',
  'embla-carousel-reactive-utils'
];
// Also include all @radix-ui/* packages used by UI components
const rootNodeModules = path.resolve('node_modules');
const { readdir } = await import('node:fs/promises');
if (existsSync(path.join(rootNodeModules, '@radix-ui'))) {
  for (const name of await readdir(path.join(rootNodeModules, '@radix-ui'))) {
    runtimePackages.push(`@radix-ui/${name}`);
  }
}

for (const pkg of runtimePackages) {
  const srcPkg = path.join(rootNodeModules, pkg);
  if (!existsSync(srcPkg)) continue;
  const dstPkg = path.join(nextAppDir, 'node_modules', pkg);
  await mkdir(path.dirname(dstPkg), { recursive: true });
  await cp(srcPkg, dstPkg, { recursive: true, dereference: true });
}

// Trim heavy build-only compilers inside next/dist/compiled that are never used at runtime
for (const trimPath of [
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'webpack'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'webpack-sources1'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'webpack-sources3'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'babel'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'terser'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'sass-loader'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'css-loader'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'postcss-loader'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'postcss-scss'),
  path.join(nextAppDir, 'node_modules', 'next', 'dist', 'compiled', 'jest-worker')
]) {
  await rm(trimPath, { recursive: true, force: true });
}

// 3. Copy runtime support assets (prompts, curriculum catalog, Windows CLI login scripts)
await writeFile(path.join(stage, 'login.cmd'), (await readFile('desktop/windows/login.cmd', 'utf8')).replace(/\r?\n/g, '\r\n'));
await writeFile(path.join(stage, 'manual.ps1'), '\uFEFF' + await readFile('desktop/windows/manual.ps1', 'utf8'));
await rm(path.join(stage, 'prompts'), { recursive: true, force: true });
await cp('prompts', path.join(stage, 'prompts'), { recursive: true });
await mkdir(path.join(stage, 'public'), { recursive: true });
await cp('public/all_subjects.md', path.join(stage, 'public', 'all_subjects.md'));

// 4. Bundle cfb for kordoc HWP/HWPX parser
await build({
  entryPoints: ['cfb'],
  outfile: path.join(stage, 'node_modules', 'cfb', 'index.js'),
  bundle: true,
  platform: 'node'
});

// 5. Bundle desktop gateway server (local encrypted SQLite DB + AI CLI bridge + Next.js proxy)
const define = {
  'import.meta.url': 'bundleUrl',
  'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(supabaseUrl),
  'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(supabaseAnonKey)
};

await build({
  entryPoints: ['desktop/server/desktop-server.mjs'],
  outfile: path.join(stage, 'desktop-server.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  banner: { js: "const bundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  define,
  alias: {
    '@/lib/server/credits': path.resolve('desktop/native/jobs.mjs'),
    '@/lib/server/work-log-access': path.resolve('desktop/native/local-work-log-access.mjs'),
    'next/server': path.resolve('desktop/native/response.mjs')
  },
  external: [
    'node:sqlite',
    'onnxruntime-node',
    'sharp',
    '@huggingface/transformers',
    '@hyzyla/pdfium',
    'puppeteer-core',
    'pdfjs-dist/*',
    'canvas'
  ],
  logLevel: 'warning'
});

console.log('Prepared standalone Electron desktop bundle in:', stage);
