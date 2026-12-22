const MarmoBadges = (() => {
  let activeTooltip;

  function createBadge(text, breakdown) {
    const badge = document.createElement("span");
    badge.className = "marmoglow-score";
    badge.textContent = text;
    const state = MarmoScores.status(text);
    if (state) badge.classList.add(state);
    if (breakdown) attachBreakdown(badge, breakdown);
    return badge;
  }

  function attachBreakdown(badge, breakdown) {
    badge.tabIndex = 0;
    badge.classList.add("has-breakdown");
    function hide() {
      if (activeTooltip?.badge !== badge) return;
      activeTooltip.tip.remove();
      badge.removeAttribute("aria-describedby");
      activeTooltip = null;
    }
    function show() {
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
      display(breakdown);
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

  function render(container, { latest, best, breakdown, bestBreakdown, incomplete }, suffix = "") {
    if (activeTooltip && container.contains(activeTooltip.badge)) activeTooltip.hide();
    const latestBadge = createBadge(latest, breakdown);
    if (incomplete) suffix = ` (incomplete)${suffix}`;
    latestBadge.textContent += suffix;
    if (!best || best === latest) return container.replaceChildren(latestBadge);
    const bestBadge = createBadge(best, bestBreakdown);
    bestBadge.textContent = `${incomplete ? "Best known" : "Best"}: ${best}`;
    latestBadge.textContent = `Latest: ${latest}${suffix}`;
    container.replaceChildren(bestBadge, latestBadge);
  }

  return { render };
})();
