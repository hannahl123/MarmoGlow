const MarmoRequests = (() => {
  const TTL = 15 * 60 * 1000;
  const inFlight = new Map();
  let blockedUntil = 0;
  let signInRequired = false;

  function cacheKey(url) {
    const user = document.querySelector('.breadcrumb > p')?.textContent.split(':')[0].trim() || '';
    return `marmoglow-score:v4:${user}:${url}`;
  }

  function cached(url) {
    try {
      const key = cacheKey(url);
      const entry = JSON.parse(sessionStorage.getItem(key));
      if (entry?.expires > Date.now() && typeof entry.latest === 'string' &&
          (entry.best === undefined || typeof entry.best === 'string')) return entry;
      if (entry) sessionStorage.removeItem(key);
    } catch { /* Storage is optional. */ }
    return null;
  }

  function save(url, result) {
    try {
      sessionStorage.setItem(cacheKey(url), JSON.stringify({ ...result, expires: Date.now() + TTL }));
    } catch { /* Keep rendering even if storage is unavailable. */ }
  }

  function loginError() {
    signInRequired = true;
    return Object.assign(new Error('Sign in to Marmoset'), { stop: true });
  }

  async function fetchPage(url) {
    // A tab can be hidden midway through scanning a long history. Let the
    // current request finish but wait before starting any further details.
    while (document.hidden) {
      await new Promise(resolve => document.addEventListener('visibilitychange', resolve, { once: true }));
    }
    if (signInRequired) throw loginError();
    if (blockedUntil > Date.now()) {
      throw Object.assign(new Error('Rate limited'), { retryAfter: blockedUntil - Date.now() });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (response.status === 401) throw loginError();
      if (response.status === 429 || response.status === 503) {
        const header = response.headers.get('Retry-After');
        const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now() || 30000;
        blockedUntil = Math.max(blockedUntil, Date.now() + Math.max(10000, delay));
        throw Object.assign(new Error('Server busy'), { retryAfter: blockedUntil - Date.now() });
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (doc.querySelector('input[type=password]') || /\/login(?:[./]|$)/i.test(response.url)) throw loginError();
      return doc;
    } finally {
      clearTimeout(timeout);
    }
  }

  function detailUrl(id) {
    return `${location.origin}/view/submission.jsp?submissionPK=${id}`;
  }

  // Only share pending work. Completed histories must be rechecked for new attempts.
  function scores(url, detail = false) {
    if (inFlight.has(url)) return inFlight.get(url);
    if (detail) {
      const previous = cached(url);
      if (previous?.breakdown) return Promise.resolve(previous);
    }
    const request = fetchPage(url).then(async doc => {
      const result = detail ? MarmoScores.testSummary(doc) :
        await MarmoScores.summarize(doc, id => scores(detailUrl(id), true));
      if (!result) {
        if (/not tested yet/i.test(doc.body.textContent)) return { latest: 'Testing...' };
        if (/did not compile|compilation (failed|error)/i.test(doc.body.textContent)) return { latest: 'Compilation error' };
        throw new Error('Missing test details');
      }
      if (!result.incomplete) save(url, result);
      return result;
    }).finally(() => inFlight.delete(url));
    inFlight.set(url, request);
    return request;
  }

  return { cached, scores, fetchPage };
})();
