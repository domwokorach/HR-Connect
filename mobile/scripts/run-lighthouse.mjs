import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';

const server = spawn(process.execPath, ['scripts/static-server.mjs'], { stdio: 'inherit' });
let chrome;
try {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  chrome = await chromeLauncher.launch({ chromeFlags: ['--headless', '--no-sandbox', '--disable-gpu'] });
  const result = await lighthouse('http://127.0.0.1:8081/login', { port: chrome.port, output: 'json', logLevel: 'error' });
  if (!result) throw new Error('Lighthouse returned no result');
  await mkdir('lighthouse-report', { recursive: true });
  await writeFile('lighthouse-report/report.json', result.report);
  const report = result.lhr;
  const thresholds = { accessibility: 0.9, 'best-practices': 0.8, performance: 0.7 };
  const failed = Object.entries(thresholds).filter(([key, minimum]) => (report.categories[key]?.score ?? 0) < minimum);
  for (const [key, minimum] of Object.entries(thresholds)) console.log(`${key}: ${Math.round((report.categories[key]?.score ?? 0) * 100)} (minimum ${minimum * 100})`);
  if (failed.length) process.exitCode = 1;
} finally {
  if (chrome) await chrome.kill();
  server.kill('SIGTERM');
}
