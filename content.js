// Each job awaits one request at a time (including nested submission details).
// Initial reads, retries and history polling all use this same queue.
(() => {
  const MAX_JOBS = 4;
  const isCourse = location.pathname.endsWith('/course.jsp');
  const queue = new Set();
  let active = 0;

  function drain() {
    while (!document.hidden && active < MAX_JOBS && queue.size) {
      const job = queue.values().next().value;
      queue.delete(job);
      active++;
      run(job).finally(() => {
        active--;
        drain();
      });
    }
  }

  function enqueue(job) {
    queue.add(job);
    drain();
  }

  async function run(job) {
    if (!job.target.isConnected) return;
    let delay;
    try {
      delay = await job.refresh();
      job.failures = 0;
    } catch (error) {
      job.onError?.(error);
      if (error.stop) return;
      job.failures = (job.failures || 0) + 1;
      if (!job.pending && job.failures > 3) return;
      const backoff = Math.min(120000, 10000 * 2 ** (job.failures - 1));
      delay = Math.max(backoff, error.retryAfter || 0);
    }
    if (delay) setTimeout(() => enqueue(job), delay);
  }

  document.addEventListener('visibilitychange', drain);

  function trackLink(link) {
    const url = link.href;
    const detail = link.pathname.endsWith('/submission.jsp') && new URL(url).searchParams.has('submissionPK');
    const container = document.createElement('span');
    link.append(container);
    let previous = MarmoRequests.cached(url);
    const freshDetail = detail && previous?.breakdown;
    MarmoBadges.render(container, previous || { latest: 'Loading…' }, previous && !freshDetail ? ' ↻' : '');
    if (freshDetail) return;

    const job = {
      target: container,
      pending: previous?.latest === 'Testing...',
      async refresh() {
        const result = await MarmoRequests.scores(url, detail);
        this.pending = result.latest === 'Testing...';
        previous = result;
        MarmoBadges.render(container, result);
        if (result.incomplete) throw new Error('Incomplete history');
        if (isCourse && this.pending) return 10000;
      },
      onError(error) {
        if (error.stop) return MarmoBadges.render(container, { latest: 'Sign in required' });
        if (previous?.incomplete) return;
        if (previous) MarmoBadges.render(container, previous, ' (stale)');
        else MarmoBadges.render(container, { latest: 'Unavailable' });
      },
    };
    // Start once near the viewport. Pending projects keep updating after scrolling.
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      enqueue(job);
    }, { rootMargin: '100px 0px' });
    observer.observe(link);
  }

  function isViewLink(link) {
    if (link.origin !== location.origin || link.textContent.trim().toLowerCase() !== 'view') return false;
    if (link.pathname.endsWith('/submission.jsp')) return true;
    if (!isCourse) return false;
    const cell = link.closest('td');
    const header = cell?.closest('table')?.rows[0]?.cells[cell.cellIndex];
    return header?.textContent.trim().toLowerCase() === 'submissions';
  }

  function watchHistory() {
    const original = MarmoScores.history(document);
    if (!original.some(row => row.score === 'Testing...')) return;
    const job = {
      target: document.body,
      pending: true,
      async refresh() {
        const rows = MarmoScores.history(await MarmoRequests.fetchPage(location.href));
        if (!rows.length) throw new Error('History unavailable');
        if (JSON.stringify(original) !== JSON.stringify(rows)) {
          location.reload();
          return;
        }
        return 15000;
      },
    };
    setTimeout(() => enqueue(job), 15000);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!isCourse && !document.querySelector('table.testResults')) watchHistory();
    Array.from(document.links).filter(isViewLink).forEach(trackLink);
  }, { once: true });
})();
