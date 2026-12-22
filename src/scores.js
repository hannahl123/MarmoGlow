const MarmoScores = (() => {
  const pending = /not tested yet|^testing(?:\.{3}|…)?$|^pending$/i;

  function scoreValue(text) {
    const fraction = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)(?:\s+(?:passed|failed))?$/i);
    if (fraction && +fraction[2] > 0 && +fraction[1] <= +fraction[2]) return +fraction[1] / +fraction[2];
    if (/^pass(?:ed)?$/i.test(text)) return 1;
    if (/^fail(?:ed)?$/i.test(text)) return 0;
    return -1;
  }

  function status(text) {
    if (pending.test(text)) return "testing";
    if (/error|not compile/i.test(text)) return "error";
    const value = scoreValue(text);
    if (value === 1) return "passed";
    if (value >= 0 || /fail/i.test(text)) return "failed";
    return "";
  }

  function column(table, pattern) {
    return Array.from(table.rows[0]?.cells || []).findIndex(cell => pattern.test(cell.textContent.trim()));
  }

  // Count visible test cases, not points: some tests may carry different weights.
  function testSummary(doc) {
    const table = doc.querySelector("table.testResults");
    if (!table) return null;
    const outcomeIndex = column(table, /^outcome$/i);
    const groups = new Map();
    let passed = 0, total = 0, errors = 0;
    for (const row of table.rows) {
      if (!row.matches("tr.r0, tr.r1") || row.cells.length < 3) continue;
      const type = row.cells[0].textContent.trim().toLowerCase() || "other";
      const outcome = row.cells[outcomeIndex < 0 ? 2 : outcomeIndex]?.textContent.trim().toLowerCase();
      if (!outcome || pending.test(outcome)) return { latest: "Testing..." };
      if (!["passed", "failed", "error", "timeout"].includes(outcome)) throw new Error("Unknown test outcome");
      if (!groups.has(type)) groups.set(type, { passed: 0, total: 0 });
      const group = groups.get(type);
      group.total++;
      total++;
      if (outcome === "passed") {
        group.passed++;
        passed++;
      } else if (outcome === "error" || outcome === "timeout") errors++;
    }
    if (!total) return null;
    const lines = Array.from(groups, ([type, counts]) =>
      `${type[0].toUpperCase()}${type.slice(1)} tests: ${counts.passed}/${counts.total}`);
    lines.push(`Total passed: ${passed}/${total}`);
    if (errors) lines.push(`Errors: ${errors}`);
    return { latest: `${passed}/${total}`, breakdown: lines.join("\n") };
  }

  function submissionUrl(row, baseUrl) {
    // Archived terms have their own deployment prefix and submission ID space.
    for (const link of row.querySelectorAll('a[href*="submission.jsp"]')) {
      const url = new URL(link.getAttribute("href"), baseUrl);
      const id = url.searchParams.get("submissionPK");
      if (url.origin === location.origin && url.pathname.endsWith("/view/submission.jsp") && /^\d+$/.test(id)) {
        return url.href;
      }
    }
  }

  function history(doc, baseUrl = location.href) {
    const tables = Array.from(doc.querySelectorAll("table:not(.testResults)"));
    const table = tables.find(t => column(t, /public\s*tests\s*score/i) >= 0)
      || tables.find(t => column(t, /score/i) >= 0)
      || tables.find(t => t.querySelector("tr.r0, tr.r1"));
    if (!table) return [];
    const scoreIndex = column(table, /score/i);
    const numberIndex = column(table, /^#$/);
    const publicOnly = /public/i.test(table.rows[0]?.cells[scoreIndex]?.textContent || "");
    const rows = [];
    for (const row of table.rows) {
      if (!row.matches("tr.r0, tr.r1")) continue;
      const cell = row.cells[scoreIndex < 0 ? 2 : scoreIndex];
      if (!cell) continue;
      const text = cell.textContent.replace(/\s+/g, " ").trim();
      let score = pending.test(text || row.textContent.trim()) ? "Testing..." : text || "No Score";
      if (scoreValue(score) >= 0 && /\/.*\s+(passed|failed)$/i.test(score)) {
        score = score.replace(/\s+(passed|failed)$/i, scoreValue(score) === 1 ? " Passed" : " Failed");
      }
      rows.push({ url: submissionUrl(row, baseUrl), score, publicOnly, number: Number(row.cells[numberIndex]?.textContent) });
    }
    if (rows.every(row => Number.isFinite(row.number))) rows.sort((a, b) => b.number - a.number);
    return rows;
  }

  async function summarize(doc, loadDetail, baseUrl) {
    if (doc.querySelector("table.testResults")) {
      const result = testSummary(doc);
      if (result) return result;
      throw new Error("Missing test results");
    }
    const rows = history(doc, baseUrl);
    if (!rows.length) {
      if (/\bno submissions?\b|\bnot (?:yet )?submitted\b/i.test(doc.body.textContent)) return { latest: "Not submitted" };
      if (/not tested yet/i.test(doc.body.textContent)) return { latest: "Testing..." };
      throw new Error("Missing submission history");
    }
    const result = {};
    let highest = -1;
    for (const { url, score, publicOnly } of rows) {
      let attempt = { latest: score };
      if ((scoreValue(score) >= 0 && (url || publicOnly)) || (url && score === "No Score")) {
        try {
          if (!url) throw new Error("Missing detail link");
          attempt = await loadDetail(url);
        } catch (error) {
          if (error.stop || error.retryAfter) throw error;
          result.incomplete = true;
          // A public-only fraction is useful, but must not compete with overall totals.
          attempt = { latest: publicOnly && scoreValue(score) >= 0 ? `${score} public` : "Unavailable" };
        }
      }
      if (!result.latest) Object.assign(result, { latest: attempt.latest, breakdown: attempt.breakdown });
      const value = scoreValue(attempt.latest);
      if (value > highest) {
        highest = value;
        result.best = attempt.latest;
        result.bestBreakdown = attempt.breakdown;
      }
      // Newest first: an older attempt cannot beat 100% or win a tie.
      if (highest === 1) break;
    }
    return result;
  }

  return { status, history, summarize, testSummary };
})();
