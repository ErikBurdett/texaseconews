import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// Run against a production build (vite preview) or the deployed site. The real
// Google script runs, but collection requests are intercepted to keep QA out of
// the site's Analytics reports. No contact forms are submitted.
const origin = process.argv[2] || 'http://127.0.0.1:4175';
const local = new URL(origin).hostname === '127.0.0.1';
const measurementId = 'G-1B4J1YS4JK';
const preferenceKey = 'texasbusiness-news:analytics';
const notice = 'This site uses Google Analytics to count visits. Advertising features are off.';
const question = 'Allow Google Analytics to count visits to this site?';
const policyFile = await readFile(new URL('../amplify.yml', import.meta.url), 'utf8');
const policy = policyFile.match(/key: Content-Security-Policy\s+value: >-\n([\s\S]*?)\n      - key:/)[1].trim().replace(/\s+/g, ' ');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function open({ viewport = { width: 1440, height: 900 }, timezoneId = 'America/Chicago', gpc = false, saved = null } = {}) {
  const context = await browser.newContext({ viewport, timezoneId });
  if (gpc) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  if (saved) await context.addInitScript(([key, value]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(key, value); sessionStorage.setItem('seeded', '1'); } }, [preferenceKey, saved]);
  const page = await context.newPage();
  const events = [];
  const problems = [];
  const loads = { tag: 0 };
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'www.googletagmanager.com' && url.pathname === '/gtag/js') {
      loads.tag++;
      await route.continue();
    } else if (/google-analytics\.com$/.test(url.hostname) || (/(^|\.)google\.com$/.test(url.hostname) && url.pathname.includes('collect')) || (url.hostname === 'www.googletagmanager.com' && url.pathname.startsWith('/td'))) {
      // Batched POST bodies hold one event per line.
      for (const line of (request.postData() || '').split('\n')) {
        const params = new URLSearchParams(url.search);
        for (const [key, value] of new URLSearchParams(line)) params.set(key, value);
        if (params.get('en')) events.push(Object.fromEntries(params));
      }
      await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    } else if (url.hostname === 's3.tradingview.com') {
      await route.fulfill({ contentType: 'application/javascript', body: '' });
    } else if (local && request.isNavigationRequest() && url.origin === origin) {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
    } else await route.continue();
  });
  const views = () => events.filter(event => event.en === 'page_view');
  const gaCookies = async () => (await context.cookies()).filter(cookie => /^_ga(_|$)/.test(cookie.name)).map(cookie => cookie.name);
  const region = page.getByRole('region', { name: 'Website analytics' });
  const buttons = () => region.getByRole('button').allTextContents().then(names => names.join(' | '));
  const focused = () => page.evaluate(() => document.activeElement?.textContent);
  const settle = async (count, timeout = 20_000) => {
    const deadline = Date.now() + timeout;
    while (views().length < count && Date.now() < deadline) await page.waitForTimeout(200);
    await page.waitForTimeout(1500);
  };
  return { context, page, events, problems, loads, views, gaCookies, region, buttons, focused, settle };
}

const results = [];
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { context, page, problems, loads, views, gaCookies, region, buttons, focused, settle } = await open({ viewport });
    await page.goto(origin + '/mission');
    await page.waitForFunction(() => Boolean(window.google_tag_manager), undefined, { timeout: 20_000 });
    await settle(1);
    assert.equal(views().length, 1, 'Exactly one initial page view');
    assert.equal(views()[0].tid, measurementId);
    assert.equal(views()[0].gcs, 'G101', 'Analytics storage granted, ad storage denied');
    assert.equal(await page.locator('#google-analytics-tag').count(), 1);
    assert.equal(await region.getByText(notice, { exact: true }).count(), 1, 'Notice shown by default');
    assert.equal(await buttons(), 'OK | Turn off analytics');
    assert.ok((await gaCookies()).length > 0, 'Analytics cookies set by default');

    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    await page.getByRole('link', { name: 'Privacy Statement', exact: true }).click();
    await page.waitForURL('**/privacy');
    assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin, 'Navigation should remain client-side');
    await settle(2);
    assert.equal(views().length, 2, 'Exactly one page view per navigation');
    assert.equal(new URL(views()[0].dl).pathname, '/mission');
    assert.equal(new URL(views()[1].dl).pathname, '/privacy');
    assert.equal(views()[1].tid, measurementId);
    assert.equal(new URL(views()[1].dr).pathname, '/mission');

    // Turning analytics off stops it at once and removes its cookies.
    await region.getByRole('button', { name: 'Turn off analytics' }).click();
    await page.waitForTimeout(800);
    assert.deepEqual(await gaCookies(), [], 'Turning analytics off removes its cookies');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), preferenceKey), 'decline');
    assert.equal(await page.evaluate(id => window[`ga-disable-${id}`], measurementId), true);
    assert.equal(await buttons(), 'Analytics preferences');
    assert.equal(await focused(), 'Analytics preferences', 'Focus moves to the preferences button');
    const sent = views().length;
    await page.getByRole('link', { name: 'Terms of Service', exact: true }).click();
    await page.waitForURL('**/terms');
    await page.waitForTimeout(2500);
    assert.equal(views().length, sent, 'No page views after turning analytics off');
    assert.deepEqual(await gaCookies(), [], 'No analytics cookies after turning analytics off');
    await page.reload();
    await page.waitForTimeout(2500);
    assert.equal(loads.tag, 1, 'A saved decline keeps the Google tag from loading');
    assert.equal(views().length, sent);

    // Turning it back on works without another reload.
    await region.getByRole('button', { name: 'Analytics preferences' }).click();
    assert.equal(await region.getByText(question, { exact: true }).count(), 1);
    assert.equal(await focused(), 'Allow analytics', 'Focus moves into the reopened notice');
    await region.getByRole('button', { name: 'Allow analytics' }).click();
    await settle(sent + 1);
    assert.equal(loads.tag, 2);
    assert.equal(views().length, sent + 1, 'Allowing analytics again counts the current page once');
    assert.equal(new URL(views().at(-1).dl).pathname, '/terms');
    assert.deepEqual(problems, [], 'No console errors or warnings');
    results.push({ scenario: 'default on, turn off, turn on', viewport: viewport.width, pageViews: views().map(event => new URL(event.dl).pathname) });
    await context.close();
  }

  {
    const { context, page, problems, loads, views, region, buttons, settle } = await open();
    await page.goto(origin + '/mission');
    await settle(1);
    await region.getByRole('button', { name: 'OK' }).click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), preferenceKey), 'allow');
    assert.equal(await buttons(), 'Analytics preferences');
    await page.reload();
    await settle(2);
    assert.equal(loads.tag, 2);
    assert.equal(views().length, 2, 'One page view per load');
    assert.equal(await buttons(), 'Analytics preferences');
    assert.deepEqual(problems, [], 'No console errors or warnings');
    results.push({ scenario: 'OK', pageViews: views().length });
    await context.close();
  }

  {
    const { context, page, problems, loads, views, gaCookies, region, settle } = await open({ timezoneId: 'Europe/Berlin' });
    await page.goto(origin + '/mission');
    await page.waitForTimeout(2500);
    assert.equal(await region.getByText(question, { exact: true }).count(), 1, 'European time zones are asked first');
    assert.equal(loads.tag, 0);
    assert.equal(views().length, 0);
    assert.deepEqual(await gaCookies(), []);
    await region.getByRole('button', { name: 'Allow analytics' }).click();
    await settle(1);
    assert.equal(loads.tag, 1);
    assert.equal(views().length, 1, 'One page view after allowing analytics');
    assert.deepEqual(problems, [], 'No console errors or warnings');
    results.push({ scenario: 'European time zone', pageViews: views().length });
    await context.close();
  }

  for (const [scenario, options] of [['Global Privacy Control', { gpc: true }], ['declined earlier', { saved: 'decline' }]]) {
    const { context, page, problems, loads, events, gaCookies, region, buttons } = await open(options);
    await page.goto(origin + '/mission');
    await page.waitForTimeout(2500);
    assert.equal(loads.tag, 0, `${scenario}: Google Analytics never loads`);
    assert.equal(events.length, 0);
    assert.deepEqual(await gaCookies(), []);
    if (options.gpc) assert.equal(await region.count(), 0, 'No notice under Global Privacy Control');
    else assert.equal(await buttons(), 'Analytics preferences');
    assert.deepEqual(problems, [], 'No console errors or warnings');
    results.push({ scenario, tagLoads: loads.tag });
    await context.close();
  }
  console.log(JSON.stringify({ origin, results }));
} finally { await browser.close(); }
