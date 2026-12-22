# MarmoGlow

A UI extension to transform University of Waterloo's Marmoset submission server into a clean, modern, and actually-usable interface.

## Features
- **Light themes**: Cream, Matcha, Sakura, and Lavender.
- **Dark themes**: Espresso, Midnight, Blackberry, and Graphite.
- **Score badges**: See the latest score beside each "view" link, plus the best score when it differs. Cached scores show ↻ while refreshing.
- **Live course results**: Projects whose latest submission is still testing are checked every 10 seconds. Badges update in place and checks stop when testing finishes. Refresh the course page to pick up new submissions for completed projects.
- **Submission history**: Individual submission pages check for changes every 15 seconds and reload when results change or a new row appears.
- **Color-Coded Badges**: Instant visual feedback with pastel green (passed), soft red (failed), and dark grey (error) badges.
- **Modern Typography**: Uses the **Quicksand** rounded font for a clean, friendly feel.
- **Theme picker**: Preview each palette with a two-colour swatch.

## Installation
1. Download or clone this repository.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable "Developer mode" in the top right.
4. Click "Load unpacked" and select the MarmoGlow folder.

## Usage
Click the palette icon in the **top-left corner** of any Marmoset page and choose a theme. A checkmark identifies your current theme. Press Escape or click outside to close the picker without changing it. Chrome saves your preference automatically.
