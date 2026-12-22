# MarmoGlow

A UI extension to transform University of Waterloo's Marmoset submission server into a clean, modern, and actually-usable interface.

## Features
- **Light themes**: Cream, Matcha, Sakura, and Lavender.
- **Dark themes**: Espresso, Midnight, Blackberry, and Graphite.
- **Score badges**: See the latest score beside each "view" link, plus the best score when it differs. Cached scores show ↻ while refreshing.
- **Live course results**: Projects whose latest submission is still testing are checked every 10 seconds. Badges update in place and checks stop when testing finishes. Refresh the course page to pick up new submissions for completed projects.
- **Submission history**: While there are pending rows, history pages check for changes every 15 seconds and reload when results change or a new row appears. Background work pauses when the tab is hidden.
- **Color-Coded Badges**: Instant visual feedback with pastel green (passed), soft red (failed), and dark grey (error) badges.
- **Modern Typography**: Uses the **Quicksand** rounded font for a clean, friendly feel.
- **Theme picker**: Preview each palette with a two-colour swatch.

## How scores work

Hover over a score or focus it with the keyboard for a breakdown. The numbers count **visible tests passed**, not weighted marks or unreleased tests. Best compares percentages, preferring the newest submission on ties. The extension checks attempts newest first and can stop at 100%. If results are missing, an incomplete badge indicates that the comparison is provisional.

The extension reads Marmoset HTML in your signed-in browser. It starts loading projects near the viewport, with at most four concurrent score requests per page. Completed details are reused for 15 minutes in the tab's site session storage, so retests may not show immediately. Refreshing the overview checks the submission histories again. If Marmoset asks you to sign in, log in and reload the page.

## Installation
1. Download or clone this repository.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable "Developer mode" in the top right.
4. Click "Load unpacked" and select the MarmoGlow folder.

## Usage
Click the palette icon in the **top-left corner** of any Marmoset page and choose a theme. A checkmark identifies your current theme. Press Escape or click outside to close the picker without changing it. Chrome saves your preference automatically.

## Development

No build step is required. The manifest loads `src/themes.js` at document start, followed by the score parser (`src/scores.js`), request and cache helpers (`src/requests.js`), badges (`src/badges.js`), and the page scheduler (`content.js`). Reload the unpacked extension after edits.

### Browser tests

Use Node.js 22+ and Playwright Chromium. From the repository root, install test dependencies outside the extension directory:

```sh
TOOLS=$(mktemp -d)
npm install --prefix "$TOOLS" playwright
"$TOOLS/node_modules/.bin/playwright" install chromium
NODE_PATH="$TOOLS/node_modules" node --test tests/extension.test.cjs
```

Set `CHROMIUM_PATH` to use a compatible existing Chromium executable. The tests load the unpacked extension with anonymized fixtures and intercept page requests; no Marmoset account is needed.
