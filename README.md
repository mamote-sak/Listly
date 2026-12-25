# Listly

A small Chrome/Chromium Manifest V3 extension. It runs locally on Myhome.ge and SS.ge listing pages and compares listing photos using perceptual hashes. For listings with matching photos, it keeps the lower-priced card. Address and apartment fields are logged for visible listings but do not determine duplicates.

## Code layout

- `sites/myhome.js` contains Myhome card discovery, photo selection, and listing detail extraction.
- `sites/ss.js` contains SS.ge card discovery, its standard and similar-app photo selectors, and detail extraction.
- `content.js` contains the shared image hashing, duplicate grouping, price comparison, hiding, and console output.
- `background.js` fetches thumbnails from the two allowlisted image hosts.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `Listly` folder.
4. Open or refresh a Myhome.ge or SS.ge search results page.

The toolbar and Chrome extension manager use the filter icon from `icons/source-screenshot.png`.

Listly reads image URLs from server-rendered listing cards and fetches thumbnails from the relevant listing image host to compare them locally. It does not send page or listing data elsewhere.

## Matching behavior

Image matching compares every listing thumbnail. On SS.ge, standard cards use all three thumbnails in `.sc-9c1f3842-5`; similar-app cards use only the single image in `.sc-2aa716a5-24`. One matching photo is enough to identify an SS.ge duplicate. Myhome.ge still requires two matching photos. Each photo is hashed as a full frame and several overlapping crops. Listings with no readable photos remain visible.

The console prints a `[Listly] Visible listings` table with listing ID, URL, price, address, area, rooms, bedrooms, and floor. On SS.ge it also prints the selected and hashed thumbnail URLs for each listing. Duplicate cards are excluded from the visible listings table.

See [PRIVACY.md](PRIVACY.md) for the extension's privacy policy.
