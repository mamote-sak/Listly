# Listly

A small Chrome/Chromium Manifest V3 extension. It runs locally on Myhome.ge and SS.ge listing pages and compares listing photos using perceptual hashes. On Myhome.ge, matching listings are resolved in favor of the lower-priced card. On SS.ge, a matching regular card with three photos takes priority over a single-photo similar-app card; within the same card type, the lower-priced card is kept. Address and apartment fields do not determine duplicates.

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

Image matching compares every listing thumbnail. On SS.ge, standard cards use all three thumbnails in `.sc-9c1f3842-5`; similar-app cards use their single photo from `.sc-2aa716a5-24` or `.sc-fa4802c8-24`. Similar-app entries are also discovered from their `similar-app-item-<id>` class when they have no listing link. One matching photo is enough to identify an SS.ge duplicate. If a duplicate group includes both card types, the standard three-photo card stays visible and the single-photo similar-app card is hidden. Cards of the same type are resolved in favor of the lower price. Before hashing, SS.ge images are cropped to exclude the bottom 10% of the image, where the site watermark may appear. Myhome.ge still requires two matching photos, compares the full image, and keeps the lower-priced duplicate. Each photo is hashed as a full frame and several overlapping crops. Listings with no readable photos remain visible.

On SS.ge, the extension logs only the first image URL for each listing, with no labels or listing details. It does not print a visible-listings table.

See [PRIVACY.md](PRIVACY.md) for the extension's privacy policy.
