import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SUITES = [
  'run.js',
  'reports-and-filters.mjs',
  'full-sheet-regression.mjs',
  'test_bug87_88.mjs',
  'test_bug89_90.mjs',
  'test_bug91_92.mjs',
  'test_bug93_96.mjs',
  'test_bug97_114.mjs',
  'test_bug115_131.mjs',
];

function runSuite(file) {
  return new Promise((resolve) => {
    console.log(`\n${'='.repeat(70)}\nRUNNING: ${file}\n${'='.repeat(70)}`);
    const child = spawn('node', [path.join(__dirname, file)], {
      stdio: 'inherit',
      env: process.env,
    });
    child.on('close', (code) => {
      resolve({ file, code });
    });
  });
}

async function main() {
  const summary = [];
  for (const s of SUITES) {
    const res = await runSuite(s);
    summary.push(res);
  }
  console.log(`\n${'='.repeat(70)}\nFINAL REGRESSION SUMMARY (BUG-01..BUG-131)\n${'='.repeat(70)}`);
  let anyFail = false;
  for (const r of summary) {
    const ok = r.code === 0;
    if (!ok) anyFail = true;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${r.file} (exit=${r.code})`);
  }
  if (anyFail) process.exit(1);
}

main();
