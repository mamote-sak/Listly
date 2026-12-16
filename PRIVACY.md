# Privacy Policy — Myhome duplicate filter

**Last updated: December 16, 2026**

Myhome duplicate filter helps hide duplicate real estate listings on Myhome.ge by comparing listing photos and keeping the lower-priced listing when matching listings use the same currency.

## Information the extension processes

While a Myhome.ge results page is open, the extension reads listing card URLs, photos, displayed prices, addresses, and apartment details such as area, rooms, bedrooms, and floor. It compares photos using perceptual hashes. The listing information and hashes are processed in the browser and kept in memory while the page or extension service worker is active. The extension does not save them to persistent storage.

The extension also writes a table of visible listing IDs, URLs, prices, addresses, and apartment details to the browser's developer console.

## Image requests

To compare photos, the extension requests listing thumbnails from `static-api-statements.tnet.ge`. These requests are made without browser cookies or credentials. The image host receives the normal technical information needed to serve the image, such as the request URL and the browser's network address. The extension does not send listing details, photo hashes, or other information to the extension developer or to another analytics service.

## Sharing and retention

The extension does not operate a server, use analytics, or transmit the listing details or comparison results to the developer or other third parties. Image data and comparison hashes are held temporarily in memory and are cleared when the relevant page or service worker is closed or restarted.

## Changes and contact

This policy will be updated if the extension's data practices change. For questions, contact the developer through [GitHub](https://github.com/mamote-sak).
