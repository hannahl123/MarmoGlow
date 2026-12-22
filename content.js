(function () {
  const storageKey = "marmoglow-theme";
  const themes = {
    light: "Cream", matcha: "Matcha", sakura: "Sakura", lavender: "Lavender",
    dark: "Espresso", midnight: "Midnight", blackberry: "Blackberry", graphite: "Graphite",
  };

  // Polling state for submission scores
  const PENDING_POLL_INTERVAL_MS = 10000; // check every 10s while pending
  const isCourse = location.pathname.endsWith("/course.jsp");
  const FULL_REFRESH_INTERVAL_MS = 15000; // re-fetch page every 15s
  let fullRefreshTimer = null;
  let pollAttempt = 0;

  // Use a synchronous first-paint hint while extension storage responds.
  const root = document.documentElement;
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark" : "light";
  root.dataset.theme = systemTheme;
  try {
    const cached = localStorage.getItem(storageKey);
    if (Object.hasOwn(themes, cached)) root.dataset.theme = cached;
  } catch { /* Site storage may be blocked. */ }

  chrome.storage.local.get([storageKey], (result) => {
    if (root.hasAttribute("data-marmoglow-toggled")) return;
    const saved = result?.[storageKey];
    setTheme(Object.hasOwn(themes, saved) ? saved : systemTheme);
    if (result && !saved) chrome.storage.local.set({ [storageKey]: systemTheme });
  });

  function setTheme(theme) {
    root.dataset.theme = theme;
    try {
      localStorage.setItem(storageKey, theme);
    } catch { /* Extension storage remains authoritative. */ }
    updateThemePicker(theme);
  }

  function updateThemePicker(theme) {
    const toggleBtn = document.getElementById("marmoglow-toggle");
    if (toggleBtn) {
      toggleBtn.title = `Choose theme (current: ${themes[theme]})`;
      toggleBtn.setAttribute("aria-label", toggleBtn.title);
      for (const option of document.querySelectorAll("#marmoglow-themes button")) {
        option.setAttribute("aria-pressed", String(option.value === theme));
      }
    }
  }

  function createThemePicker(toggle) {
    toggle.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="none" stroke="currentColor" stroke-width="1.8"
          d="M12 2a10 10 0 0 0 0 20c2 0 2.8-1.6 2-3.1S14 16 16 16h1.5C20.5 16 22 14 22 11 22 6 17.5 2 12 2Z"/>
        <circle cx="6.5" cy="12" r="1.4"/>
        <circle cx="9" cy="7.5" r="1.4"/>
        <circle cx="14" cy="6.8" r="1.4"/>
        <circle cx="17.7" cy="10.4" r="1.4"/>
      </svg>`;
    const panel = document.createElement("div");
    panel.id = "marmoglow-themes";
    panel.hidden = true;
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "Colour theme");
    toggle.setAttribute("aria-controls", panel.id);
    toggle.setAttribute("aria-expanded", "false");

    function close(restoreFocus) {
      panel.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      if (restoreFocus) toggle.focus();
    }

    for (const [id, name] of Object.entries(themes)) {
      const option = document.createElement("button");
      option.type = "button";
      option.value = id;
      const swatch = document.createElement("span");
      swatch.dataset.theme = id;
      option.append(swatch, name);
      option.addEventListener("click", () => {
        root.setAttribute("data-marmoglow-toggled", "");
        setTheme(id);
        chrome.storage.local.set({ [storageKey]: id });
        close(true);
      });
      panel.append(option);
    }
    toggle.addEventListener("click", () => {
      if (!panel.hidden) return close(false);
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      panel.querySelector('[aria-pressed="true"]')?.focus();
    });
    document.addEventListener("click", (event) => {
      if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) close(false);
    });
    document.addEventListener("keydown", (event) => {
      if (!panel.hidden && event.key === "Escape") close(true);
    });
    document.body.append(toggle, panel);
    updateThemePicker(root.dataset.theme);
  }

  /** Create a score badge element. */
  function createBadge(scoreText) {
    const badge = document.createElement("span");
    badge.className = "marmoglow-score";
    badge.textContent = scoreText;

    const lowerScore = scoreText.toLowerCase();

    if (scoreText.includes("/")) {
      const parts = scoreText.split("/");
      const got = parseInt(parts[0].trim());
      const total = parseInt(parts[1].trim());
      if (got === total && total > 0) {
        badge.classList.add("passed");
      } else if (got < total || got === 0) {
        badge.classList.add("failed");
      }
    } else if (lowerScore.includes("error") || lowerScore.includes("not compile")) {
      badge.classList.add("error");
    } else if (lowerScore.includes("fail")) {
      badge.classList.add("failed");
    } else if (lowerScore.includes("pass")) {
      badge.classList.add("passed");
    } else if (scoreText === "Testing...") {
      badge.classList.add("testing");
    }

    return badge;
  }

  /**
   * Refresh scores by re-fetching the current page and comparing.
   * If any row's score changed, reload the page so Marmoset re-renders natively.
   */
  async function refreshScores() {
    pollAttempt++;

    try {
      // Re-fetch the current page
      const sep = window.location.href.includes("?") ? "&" : "?";
      const pageUrl = window.location.href + sep + "t=" + Date.now();
      const response = await fetch(pageUrl, {
        cache: "no-store",
        credentials: "include",
      });
      if (!response.ok) return;

      const html = await response.text();
      const parser = new DOMParser();
      const fetchedDoc = parser.parseFromString(html, "text/html");

      // Extract scores from fetched page
      const fetchedRows = fetchedDoc.querySelectorAll("tr.r0, tr.r1");
      const fetchedScores = [];
      let hasPending = false;

      for (const row of fetchedRows) {
        const cells = Array.from(row.querySelectorAll("td"));
        let scoreText = (cells[2]?.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!scoreText) scoreText = "No Score";
        fetchedScores.push(scoreText);
        if (scoreText.toLowerCase().includes("not tested yet")) hasPending = true;
      }

      // Extract current DOM scores for comparison
      const domRows = document.querySelectorAll("tr.r0, tr.r1");
      const oldScores = [];
      for (const row of domRows) {
        const cells = Array.from(row.querySelectorAll("td"));
        // Get raw text, excluding our injected badges
        const cell = cells[2]?.cloneNode(true);
        cell?.querySelectorAll(".marmoglow-score").forEach((badge) => badge.remove());
        const rawText = (cell?.textContent ?? "").replace(/\s+/g, " ").trim();
        oldScores.push(rawText || "No Score");
      }

      // Compare: did anything change (row count or any score value)?
      let changed = fetchedScores.length !== oldScores.length;
      if (!changed) {
        for (let i = 0; i < fetchedScores.length; i++) {
          if (fetchedScores[i] !== oldScores[i]) {
            changed = true;
            console.log(
              `[MarmoGlow] Change detected: row ${i + 1}: "${oldScores[i]}" -> "${fetchedScores[i]}"`
            );
            break;
          }
        }
      }

      if (changed) {
        console.log("[MarmoGlow] Reloading page to show updated results...");
        window.location.reload();
        return;
      }

      // If nothing changed and nothing is pending, stop polling
      if (!hasPending && pollAttempt > 3) {
        console.log("[MarmoGlow] All scores settled. Stopping refresh loop.");
        clearInterval(fullRefreshTimer);
        fullRefreshTimer = null;
        return;
      }

      console.log(`[MarmoGlow] No changes (attempt ${pollAttempt})${hasPending ? ", still pending..." : ""}`);
    } catch (e) {
      console.error("[MarmoGlow] Refresh failed:", e);
    }
  }

  /** Start the periodic refresh timer. */
  function startRefreshLoop() {
    fullRefreshTimer = setInterval(refreshScores, FULL_REFRESH_INTERVAL_MS);
  }

  const SCORE_CACHE_TTL = 15 * 60 * 1000;
  const MAX_SCORE_REQUESTS = 4;

  function scoreValue(text) {
    const fraction = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (fraction && Number(fraction[2]) > 0) return Number(fraction[1]) / Number(fraction[2]);
    if (/^pass(?:ed)?$/i.test(text)) return 1;
    if (/^fail(?:ed)?$/i.test(text)) return 0;
    return -1;
  }

  // Count visible test cases, not points: some tests may carry different weights.
  function testSummary(doc) {
    const table = doc.querySelector("table.testResults");
    if (!table) return null;
    const groups = new Map();
    let passed = 0, total = 0, errors = 0;
    for (const row of table.rows) {
      if (!row.matches("tr.r0, tr.r1") || row.cells.length < 3) continue;
      const type = row.cells[0].textContent.trim().toLowerCase() || "other";
      const outcome = row.cells[2].textContent.trim().toLowerCase();
      if (!outcome || /not tested yet|testing|pending/.test(outcome)) return { latest: "Testing..." };
      if (!groups.has(type)) groups.set(type, { passed: 0, total: 0 });
      const group = groups.get(type);
      group.total++;
      total++;
      if (outcome === "passed") {
        group.passed++;
        passed++;
      } else if (outcome === "error") errors++;
    }
    if (!total) return null;
    const lines = Array.from(groups, ([type, counts]) =>
      `${type[0].toUpperCase()}${type.slice(1)} tests: ${counts.passed}/${counts.total}`);
    lines.push(`Total passed: ${passed}/${total}`);
    if (errors) lines.push(`Errors: ${errors}`);
    return { latest: `${passed}/${total}`, breakdown: lines.join("\n") };
  }

  function submissionId(row) {
    for (const link of row.querySelectorAll('a[href*="submission.jsp"]')) {
      const url = new URL(link.getAttribute("href"), `${location.origin}/view/`);
      const id = url.searchParams.get("submissionPK");
      if (url.origin === location.origin && url.pathname === "/view/submission.jsp" && /^\d+$/.test(id)) return id;
    }
  }

  function detailUrl(id) {
    return new URL(`/view/submission.jsp?submissionPK=${id}`, location.origin).href;
  }

  const scoreKey = (url) => `marmoglow-score:v3:${url}`;

  function saveScore(key, scores) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ...scores, expires: Date.now() + SCORE_CACHE_TTL }));
    } catch { /* Fresh scores still work without storage. */ }
  }

  async function fetchPage(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return new DOMParser().parseFromString(await response.text(), "text/html");
    } finally {
      clearTimeout(timeout);
    }
  }

  async function detailScore(id) {
    const url = detailUrl(id);
    const key = scoreKey(url);
    const cached = readScore(key);
    if (cached?.breakdown) return cached;
    const doc = await fetchPage(url);
    const result = testSummary(doc);
    if (result?.breakdown) saveScore(key, result);
    return result;
  }

  async function submissionScores(doc) {
    const summary = testSummary(doc);
    if (summary) return summary;
    const first = doc.querySelector('tr.r0 a[href*="submission.jsp?submissionPK="], tr.r1 a[href*="submission.jsp?submissionPK="]')?.closest("tr")
      || doc.querySelector("tr.r0, tr.r1");
    if (!first) {
      if (/\bno submissions?\b|\bnot (?:yet )?submitted\b/i.test(doc.body.textContent)) {
        return { latest: "Not submitted" };
      }
      throw new Error("Missing submission row");
    }

    // Marmoset lists submissions newest first. Keep ties with the newest result.
    const table = first.closest("table");
    let latest, best, latestId, bestId, breakdown, bestBreakdown;
    const publicOnly = /public\s*tests\s*score/i.test(table.rows[0]?.cells[2]?.textContent || "");
    let highest = -1;
    for (const row of table.rows) {
      if (!row.matches("tr.r0, tr.r1")) continue;
      const raw = row.cells[2]?.textContent.replace(/\s+/g, " ").trim();
      const pending = /not tested yet|^testing(?:\.{3}|…)?$/i.test(raw || row.textContent.trim());
      const id = submissionId(row);
      let score = pending ? "Testing..." : raw || "No Score";
      let details;
      // Await one detail at a time per worker, so history size cannot multiply concurrency.
      if (!pending && id && (publicOnly || scoreValue(score) >= 0)) {
        details = await detailScore(id);
        if (details) score = details.latest;
        else if (publicOnly && scoreValue(score) >= 0) throw new Error("Missing test results");
      } else if (!pending && publicOnly && scoreValue(score) >= 0) {
        throw new Error("Missing submission link");
      }
      if (latest === undefined) {
        latest = score;
        latestId = id;
        breakdown = details?.breakdown;
      }
      const value = scoreValue(score);
      if (value > highest) {
        highest = value;
        best = score;
        bestId = id;
        bestBreakdown = details?.breakdown;
      }
    }
    return { latest, best, latestId, bestId, breakdown, bestBreakdown };
  }

  let activeTooltip;
  function attachBreakdown(badge, id, breakdown) {
    if (!breakdown && !/^\d+$/.test(id)) return;
    badge.tabIndex = 0;
    badge.classList.add("has-breakdown");
    let pending;
    function hide() {
      if (activeTooltip?.badge !== badge) return;
      activeTooltip.tip.remove();
      badge.removeAttribute("aria-describedby");
      activeTooltip = null;
    }
    async function show() {
      if (activeTooltip?.badge === badge) return;
      activeTooltip?.hide();
      const tip = document.createElement("div");
      tip.id = "marmoglow-breakdown";
      tip.setAttribute("role", "tooltip");
      document.body.append(tip);
      activeTooltip = { badge, tip, hide };
      badge.setAttribute("aria-describedby", tip.id);
      function display(text) {
        if (!tip.isConnected) return;
        tip.textContent = text;
        const rect = badge.getBoundingClientRect();
        tip.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - tip.offsetWidth - 8))}px`;
        tip.style.top = `${rect.bottom + tip.offsetHeight + 12 < innerHeight
          ? rect.bottom + 6 : Math.max(8, rect.top - tip.offsetHeight - 6)}px`;
      }
      if (breakdown) return display(breakdown);
      display("Loading test results…");
      try {
        pending ??= fetch(`/view/submission.jsp?submissionPK=${id}`, {
          cache: "no-store", signal: AbortSignal.timeout(15000),
        }).then(async (response) => {
          if (!response.ok) throw new Error("Submission unavailable");
          const doc = new DOMParser().parseFromString(await response.text(), "text/html");
          return testSummary(doc)?.breakdown;
        });
        breakdown = await pending;
        display(breakdown || "No test breakdown available");
      } catch {
        display("Could not load test results");
      } finally {
        pending = null;
      }
    }
    badge.addEventListener("mouseenter", show);
    badge.addEventListener("mouseleave", hide);
    badge.addEventListener("focus", show);
    badge.addEventListener("blur", hide);
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") activeTooltip?.hide();
  });
  window.addEventListener("scroll", () => activeTooltip?.hide(), true);
  window.addEventListener("resize", () => activeTooltip?.hide());

  function renderScores({ latest, best, latestId, bestId, breakdown, bestBreakdown }, suffix = "") {
    const latestBadge = createBadge(latest);
    if (latest !== "Testing...") attachBreakdown(latestBadge, latestId, breakdown);
    latestBadge.textContent += suffix;
    if (!best || best === latest) return [latestBadge];
    const bestBadge = createBadge(best);
    attachBreakdown(bestBadge, bestId, bestBreakdown);
    bestBadge.textContent = `Best: ${best}`;
    latestBadge.textContent = `Latest: ${latest}${suffix}`;
    return [bestBadge, latestBadge];
  }

  function readScore(key) {
    try {
      const entry = JSON.parse(sessionStorage.getItem(key));
      if (typeof entry?.latest === "string" &&
          (entry.best === undefined || typeof entry.best === "string") && entry.expires > Date.now()) {
        return entry;
      }
      if (entry) sessionStorage.removeItem(key);
    } catch { /* Site storage may be blocked or invalid. */ }
    return null;
  }

  function showInitialScores() {
    const viewLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
      if (a.origin !== location.origin || a.textContent.trim().toLowerCase() !== "view") {
        return false;
      }
      if (a.href.includes("submission.jsp")) return true;
      if (!isCourse) return false;

      // Course links can point to a project's submission list rather than submission.jsp.
      const cell = a.closest("td");
      const header = cell?.closest("table")?.rows[0]?.cells[cell.cellIndex];
      return header?.textContent.trim().toLowerCase() === "submissions";
    });

    // Paint every badge before starting any network requests.
    const queue = viewLinks.map((link) => {
      const key = scoreKey(link.href);
      const cached = readScore(key);
      const badge = document.createElement("span");
      if (cached) {
        badge.append(...renderScores(cached, " ↻"));
        badge.title = "Last known scores — refreshing";
      } else {
        badge.append(createBadge("Loading…"));
      }
      link.appendChild(badge);
      return { link, key, badge, cached };
    });

    // Initial loads and pending retries share the same concurrency limit.
    let active = 0;
    function drainQueue() {
      while (active < MAX_SCORE_REQUESTS && queue.length) {
        active++;
        worker();
      }
    }

    async function worker() {
      while (queue.length) {
        const job = queue.shift();
        const { link, key, badge, cached } = job;
        if (!badge.isConnected) continue;
        try {
          const url = new URL(link.href);
          url.searchParams.set("t", Date.now());
          const scores = await submissionScores(await fetchPage(url));
          if (activeTooltip && badge.contains(activeTooltip.badge)) activeTooltip.hide();
          job.cached = scores;
          badge.removeAttribute("title");
          badge.replaceChildren(...renderScores(scores));
          saveScore(key, scores);
        } catch {
          badge.removeAttribute("title");
          if (activeTooltip && badge.contains(activeTooltip.badge)) activeTooltip.hide();
          if (cached) badge.replaceChildren(...renderScores(cached, " (stale)"));
          else badge.replaceChildren(createBadge("Unavailable"));
        }

        if (isCourse && job.cached?.latest === "Testing...") {
          setTimeout(() => {
            queue.push(job);
            drainQueue();
          }, PENDING_POLL_INTERVAL_MS);
        }
      }
      active--;
    }

    drainQueue();
  }

  function init() {
    // Create Toggle Button
    const toggleBtn = document.createElement("button");
    toggleBtn.id = "marmoglow-toggle";
    toggleBtn.type = "button";
    createThemePicker(toggleBtn);

    // Load scores initially, then start polling for changes
    showInitialScores();
    if (!isCourse) startRefreshLoop();

    // Clean up on page unload
    window.addEventListener("pagehide", () => {
      if (fullRefreshTimer) clearInterval(fullRefreshTimer);
    }, { once: true });
  }

  // Score parsing needs the complete table, not just the opening body tag.
  document.addEventListener("DOMContentLoaded", init, { once: true });
})();
