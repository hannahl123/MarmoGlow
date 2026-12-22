(function () {
  const storageKey = "marmoglow-theme";
  const themes = {
    light: "Cream", matcha: "Matcha", sakura: "Sakura", lavender: "Lavender",
    dark: "Espresso", midnight: "Midnight", blackberry: "Blackberry", graphite: "Graphite",
  };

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

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.createElement("button");
    toggle.id = "marmoglow-toggle";
    toggle.type = "button";
    createThemePicker(toggle);
  }, { once: true });
})();
