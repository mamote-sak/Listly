# Myhome duplicate filter

A small Chrome/Chromium Manifest V3 extension. It runs locally on Myhome.ge pages and compares listing photos using perceptual hashes. For listings with matching photos, it keeps the lower-priced card. Address and apartment fields are logged for visible listings but do not determine duplicates.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `myhome-deduper` folder.
4. Open or refresh a Myhome.ge search results page.

The toolbar and Chrome extension manager use the filter icon from `icons/source-screenshot.png`.

The deduper reads image URLs from the server-rendered listing cards and fetches their thumbnails from Myhome's image host to compare them locally. It does not send page or listing data elsewhere.

## Matching behavior

Image matching compares every thumbnail found in each card. Each photo is hashed as a full frame and several overlapping crops to tolerate cropping and watermarks. Two identical thumbnail URLs are an immediate match; otherwise, two or more close crop-aware perceptual-hash matches are required. If both listings have only one image, that image must be a close match. Listings with no readable photos remain visible.

The console prints only a `[Myhome deduper] Visible listings` table with listing ID, URL, price, address, area, rooms, bedrooms, and floor. Duplicate cards are excluded from this table.

See [PRIVACY.md](PRIVACY.md) for the extension's privacy policy.
