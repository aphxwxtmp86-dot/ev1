const puppeteer = require('/home/claude/harness/node_modules/puppeteer-core');
const fs = require('fs'), path = require('path');
const THREE_DIR = '/home/claude/simtest/node_modules/three';
const MOCK = '/home/claude/simtest/mock';
const seed = JSON.parse(fs.readFileSync('/mnt/user-data/uploads/b312ed91-seed-data.json', 'utf8'));
seed.access = { U_REQ: { role: 'requester', email: 'req@test.local' }, U_VIEW: { role: 'viewer', email: 'view@test.local' }, U_PROC: { role: 'processor' } };
seed.commands = {};
exports.launch = async (w = 1600, h = 900) => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 1800000,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${w},${h}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  const log = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', e => log.push('[pageerror] ' + e.message));
  page.on('requestfailed', r => { if (!/fonts\.g/.test(r.url())) log.push('[reqfail] ' + r.url()); });
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    let m;
    if ((m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.180\.0\/(.*)$/))) return req.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'text/javascript', body: fs.readFileSync(path.join(THREE_DIR, m[1])) });
    if ((m = u.match(/gstatic\.com\/firebasejs\/11\.10\.0\/(firebase-\w+\.js)$/))) return req.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'text/javascript', body: fs.readFileSync(path.join(MOCK, m[1])) });
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return req.respond({ status: 200, contentType: 'text/css', body: '' });
    if (u.startsWith('http://localhost')) return req.continue();
    log.push('[blocked external] ' + u); return req.abort();
  });
  await page.evaluateOnNewDocument(fs.readFileSync(path.join(MOCK, 'mock-core.js'), 'utf8') + `;window.__mock.data = ${JSON.stringify(seed)};`);
  return { browser, page, log };
};
exports.sleep = (ms) => new Promise(r => setTimeout(r, ms));
