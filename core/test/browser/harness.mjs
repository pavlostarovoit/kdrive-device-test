// Сервер і запуск Chrome для перевірок ядра (шлях до браузера — змінна CHROME).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const here = import.meta.dirname;
const files = {
  '/protocols-core.js': join(here, '../../dist/protocols-core.js'),
  '/scenario.js': join(here, 'scenario.js'),
  '/sw.js': join(here, 'sw.js'),
};
const server = createServer((req, res) => {
  const file = files[req.url];
  // Сувора CSP: ядру не потрібні ні eval, ні WebAssembly.
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'");
  res.setHeader('Content-Type', file ? 'text/javascript' : 'text/html');
  res.end(file ? readFileSync(file) : '<!doctype html><title>check</title>');
}).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
export const url = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'chrome-'));

export async function withPage(work, options = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', userDataDir: profile, args: ['--no-sandbox', ...(options.args ?? [])],
    headless: options.headless ?? true,
    // Без UTF-8 Chrome на Linux губить кириличні назви каталогів.
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
  });
  try {
    const page = await browser.newPage();
    await page.goto(url);
    const onPage = (step, ...args) => page.evaluate(async (s, a) => (await import('/scenario.js')).steps[s](...a), step, args);
    const inWorker = (step, ...args) =>
      page.evaluate(async (s, a) => {
        await navigator.serviceWorker.register('/sw.js', { type: 'module' });
        const { active } = await navigator.serviceWorker.ready;
        const channel = new MessageChannel();
        const reply = new Promise((resolve) => (channel.port1.onmessage = (e) => resolve(e.data)));
        active.postMessage({ step: s, args: a }, [channel.port2]);
        const { value, error } = await reply;
        if (error) throw new Error(error);
        return value;
      }, step, args);
    return await work({ page, onPage, inWorker, version: await browser.version() });
  } finally {
    await browser.close();
  }
}

export function cleanup() {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
