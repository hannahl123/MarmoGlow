// Run with node --test tests/extension.test.cjs and Playwright on NODE_PATH.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const base = 'https://marmoset.student.cs.uwaterloo.ca/view/';
let browser;
before(async () => {
  browser = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROMIUM_PATH,
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
});
after(async () => browser?.close());

// Anonymized Marmoset table layouts. All browser requests are intercepted locally.
function course(ids) {
  return `<table><tr><th>Project</th><th>Submissions</th></tr>${ids.map(id =>
    `<tr class="r1" style="height:80px"><td>${id}</td><td><a href="submissions.jsp?projectPK=${id}">view</a></td></tr>`
  ).join('')}</table>`;
}
function history(rows) {
  return `<table><tr><th>#</th><th>submitted</th><th>public tests <br>score</th>
    <th>detailed<br>test results</th><th>Download</th></tr>${rows.map(([number, id, score]) =>
    `<tr class="r0"><td>${number}</td><td>Fri</td><td>${score}</td><td><a href="/view/submission.jsp?submissionPK=${id}">view</a></td><td>download</td></tr>`
  ).join('')}</table>`;
}
function details(passed, total = 12) {
  return `<table class="testResults"><tr><th>type</th><th>test #</th><th>outcome</th></tr>${
    Array.from({ length: total }, (_, i) => `<tr class="r${i%2}"><td>${i < 3 ? 'public' : 'secret'}</td><td>${i}</td><td>${i < passed ? 'passed' : 'failed'}</td><td>1</td></tr>`).join('')
  }</table>`;
}
async function fixture(t, pages, start = 'course.jsp', site = base) {
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.bringToFront();
  page.setDefaultTimeout(4000);
  const hits = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.href.startsWith(site)) return route.abort();
    url.searchParams.delete('t');
    const key = url.href.slice(site.length);
    hits.push(key);
    const result = typeof pages[key] === 'function' ? await pages[key]() : pages[key];
    if (typeof result === 'string') return route.fulfill({ contentType: 'text/html', body: result });
    return route.fulfill({ status: result || 404 });
  });
  await page.goto(site + start);
  return { page, hits, badges: page.locator('.marmoglow-score') };
}
const project = id => `submissions.jsp?projectPK=${id}`;
const detail = id => `submission.jsp?submissionPK=${id}`;

test('uses visible totals, not public marks; keeps Best, Latest and tooltip on reload', async t => {
  const { page, hits, badges } = await fixture(t, {
    'course.jsp': course([1]), [project(1)]: history([[2, 2, '3 / 3'], [1, 1, '3 / 3']]),
    [detail(1)]: details(12), [detail(2)]: details(7),
  });
  for (let i = 0; i < 2; i++) {
    if (i) await page.reload();
    await page.getByText('Latest: 7/12', { exact: true }).waitFor();
    assert.deepEqual(await badges.allTextContents(), ['Best: 12/12', 'Latest: 7/12']);
    await badges.first().focus();
    assert.match(await page.getByRole('tooltip').textContent(), /Secret tests: 9\/9/);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('tooltip').count(), 0);
  }
  assert.equal(hits.filter(x => x.startsWith('submission.jsp')).length, 2);
});

test('theme is restored at first frame', async t => {
  const { page } = await fixture(t, { 'course.jsp': '<h1>Projects</h1>' });
  await page.locator('#marmoglow-toggle').click();
  await page.getByRole('button', { name: 'Midnight' }).click();
  await page.addInitScript(() => requestAnimationFrame(() => { window.firstTheme = document.documentElement.dataset.theme; }));
  await page.reload();
  await page.waitForFunction(() => window.firstTheme);
  assert.equal(await page.evaluate(() => window.firstTheme), 'midnight');
});

test('cold load skips offscreen projects and older attempts after a perfect result', async t => {
  const pages = { 'course.jsp': course(Array.from({length: 30}, (_, i) => i + 1)) };
  for (let id = 1; id <= 30; id++) {
    const rows = Array.from({length: 10}, (_, i) => [10-i, id*100+i, '3 / 3']);
    pages[project(id)] = history(rows);
    for (const [, n] of rows) pages[detail(n)] = details(12);
  }
  const { page, hits, badges } = await fixture(t, pages);
  await page.getByText('12/12', { exact: true }).first().waitFor();
  await page.waitForTimeout(600);
  t.diagnostic(`Initial background requests: ${hits.length - 1}`);
  assert(!hits.includes(project(30)));
  assert(!hits.includes(detail(101)));
  await badges.last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('.marmoglow-score')].at(-1).textContent === '12/12');
});

test('sorts attempts by number, compares percentages and deduplicates shared requests', async t => {
  const { page, hits } = await fixture(t, {
    'course.jsp': course([1, 1]),
    [project(1)]: history([[1, 1, '3/3'], [2, 2, '3/3'], [3, 3, '3/3']]),
    [detail(1)]: details(9, 10), [detail(2)]: details(10, 12), [detail(3)]: details(7, 10),
  });
  await page.getByText('Best: 9/10').nth(1).waitFor();
  assert.equal(await page.getByText('Latest: 7/10').count(), 2);
  assert.deepEqual(hits, ['course.jsp', project(1), detail(3), detail(2), detail(1)]);
});

test('archived courses preserve the term prefix for absolute and relative detail links', async t => {
  const site = new URL('/marmoset-w25-f25/view/', base).href;
  const { page, hits } = await fixture(t, {
    'course.jsp': course([1, 2]),
    [project(1)]: history([[1, 1, '2 / 2']]).replace('/view/', '/marmoset-w25-f25/view/'),
    [project(2)]: history([[1, 2, '2 / 2']]).replace('/view/', ''),
    [detail(1)]: details(2, 2), [detail(2)]: details(5, 6),
  }, 'course.jsp', site);
  await page.getByText('2/2', { exact: true }).waitFor();
  await page.getByText('5/6', { exact: true }).waitFor();
  assert(hits.includes(detail(1)) && hits.includes(detail(2)));
});

test('one broken detail does not discard other attempts or promote public marks', async t => {
  const { page, badges } = await fixture(t, {
    'course.jsp': course([1]), [project(1)]: history([[2, 2, '3/3'], [1, 1, '3/3']]),
    [detail(2)]: 500, [detail(1)]: details(8),
  });
  await page.getByText('Best known: 8/12').waitFor();
  assert.deepEqual(await badges.allTextContents(), ['Best known: 8/12', 'Latest: 3/3 public (incomplete)']);
});

test('an expired session stops the remaining queued requests', async t => {
  const pages = { 'course.jsp': course([1,2,3,4,5,6]) };
  for (let i = 1; i <= 6; i++) pages[project(i)] = '<form><input type="password"></form>';
  const { page, hits } = await fixture(t, pages);
  await page.getByText('Sign in required').nth(5).waitFor();
  assert(hits.length <= 5);
});

test('rate limiting pauses the queue rather than requesting every remaining project', async t => {
  const pages = { 'course.jsp': course([1,2,3,4,5,6]) };
  for (let i = 1; i <= 6; i++) pages[project(i)] = 429;
  const { page, hits } = await fixture(t, pages);
  await page.getByText('Unavailable').nth(5).waitFor();
  assert(hits.length <= 5);
});

test('a partial fraction takes precedence over a contradictory passed label', async t => {
  const { page } = await fixture(t, {
    'course.jsp': course([1]),
    [project(1)]: '<table><tr><th>#</th><th>score</th></tr><tr class="r0"><td>1</td><td>3/6 Passed</td></tr></table>',
  });
  assert.equal(await page.locator('.marmoglow-score.failed').textContent(), '3/6 Failed');
});

test('pending projects settle without a reload; complete ones stay idle', async t => {
  let attempts = 0;
  const { page, hits } = await fixture(t, {
    'course.jsp': course([1, 2]),
    [project(1)]: () => history([[1, 1, ++attempts === 1 ? 'Not tested yet' : '3/3']]),
    [project(2)]: history([[1, 2, '3/3']]),
    [detail(1)]: details(11), [detail(2)]: details(12),
  });
  await page.getByText('Testing...', { exact: true }).waitFor();
  await page.getByText('11/12', { exact: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(10500);
  assert.equal(attempts, 2);
  assert.equal(hits.filter(x => x === project(2)).length, 1);
  assert.equal(hits.filter(x => x === 'course.jsp').length, 1);
});
