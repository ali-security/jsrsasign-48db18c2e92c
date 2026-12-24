// Run jsrsasign's QUnit 1.x browser test pages (test/qunit-do-*.html,
// test/x509crl.html) in headless Chrome and report per-page and total counts.
// Usage: node .github/seal/run-qunit.js <chrome-path> [page-filter]
// Run from the repository root; puppeteer-core must be resolvable via NODE_PATH.
'use strict';
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const chrome = process.argv[2];
const filter = process.argv[3] || '';
const testDir = path.resolve('test');
let pages = fs.readdirSync(testDir)
  .filter(f => /^qunit-do-.*\.html$/.test(f) || f === 'x509crl.html')
  .sort();
if (filter) pages = pages.filter(f => f.includes(filter));
if (pages.length === 0) { console.error(`no QUnit page matches filter "${filter}"`); process.exit(1); }

// QUnit 1.x defines its callback registrars after window.QUnit is set; register
// once the DOM is parsed (the tests start on window load).
const HOOK = `
  window.__seal = { tests: [], done: null };
  document.addEventListener('DOMContentLoaded', function () {
    if (!window.QUnit) { window.__seal.done = { noqunit: true }; return; }
    QUnit.testDone(function (d) {
      window.__seal.tests.push({ module: d.module, name: d.name, failed: d.failed, passed: d.passed, total: d.total });
    });
    QUnit.log(function (d) {
      if (!d.result) (window.__seal.fails = window.__seal.fails || []).push(
        (d.module || '') + ' :: ' + (d.name || '') + ' :: ' + (d.message || '') +
        (d.expected !== undefined ? ' expected=' + String(d.expected).slice(0, 120) : '') +
        (d.actual !== undefined ? ' actual=' + String(d.actual).slice(0, 120) : ''));
    });
    QUnit.done(function (d) { window.__seal.done = d; });
  });`;

(async () => {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-gpu'],
  });
  let totTests = 0, totFailedTests = 0, totAsserts = 0, totFailedAsserts = 0;
  const failedPages = [];
  for (const p of pages) {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(HOOK);
    let res;
    try {
      await page.goto('file://' + path.join(testDir, p), { waitUntil: 'load', timeout: 120000 });
      await page.waitForFunction('window.__seal && window.__seal.done', { timeout: 600000, polling: 500 });
      res = await page.evaluate(() => window.__seal);
    } catch (e) {
      res = { error: String(e) };
    }
    await page.close();
    if (res.error || !res.done || res.done.noqunit) {
      console.log(`PAGE ${p}: ERROR ${res.error || 'QUnit did not load'}`);
      failedPages.push(p);
      continue;
    }
    const tests = res.tests.length;
    const failedTests = res.tests.filter(t => t.failed > 0);
    totTests += tests; totFailedTests += failedTests.length;
    totAsserts += res.done.total; totFailedAsserts += res.done.failed;
    console.log(`PAGE ${p}: ${tests - failedTests.length}/${tests} tests passed, ${res.done.passed}/${res.done.total} assertions passed`);
    if (failedTests.length || res.done.failed) {
      failedPages.push(p);
      for (const t of failedTests) console.log(`  FAILED TEST ${t.module} :: ${t.name} (${t.failed}/${t.total} assertions failed)`);
      for (const f of (res.fails || [])) console.log(`  FAILED ASSERTION ${f}`);
    }
    if (tests === 0) failedPages.push(p);
  }
  await browser.close();
  console.log('');
  console.log(`QUnit summary: ${pages.length} pages, ${totTests} tests, ${totTests - totFailedTests} passed, ${totFailedTests} failed; ${totAsserts} assertions, ${totAsserts - totFailedAsserts} passed, ${totFailedAsserts} failed`);
  if (failedPages.length) {
    console.log(`QUnit FAILED pages: ${[...new Set(failedPages)].join(', ')}`);
    process.exit(1);
  }
})().catch(e => { console.error(e); process.exit(1); });
