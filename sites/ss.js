(() => {
  const normalizeText = node => (node?.innerText || "").replace(/\s+/gu, " ").trim().toLocaleLowerCase();
  const photoStripSelector = '[class*="sc-9c1f3842-5"]';
  const similarCardSelector = '[class*="similar-app-item-"]';
  const similarImageSelector = '[class*="sc-2aa716a5-24"] img';

  function hasStandardCardPhotos(node) {
    return Boolean(node.querySelector(`${photoStripSelector} img[src], ${photoStripSelector} img[data-src]`));
  }

  globalThis.ListlySiteAdapter = {
    name: "SS.ge",
    requiredPhotoMatches: 1,
    imageLogTitle: "SS.ge carousel image URLs",

    extractDetails(card) {
      const address = normalizeText(card.querySelector('a[href*="/udzravi-qoneba/l?"] p, p[class*="sc-6e54cb25-4"]'));
      const values = [...card.querySelectorAll('[class*="sc-2aa716a5-17"]')].map(normalizeText);
      const title = normalizeText(card.querySelector("h2"));
      const rooms = title.match(/(\d+)\s*(?:ოთახიანი|ოთახი|room)/iu)?.[1] || "";
      return { address, area: values[0] || "", rooms, bedrooms: values[1] || "", floor: values[2] || "" };
    },

    findCard(anchor, listingId) {
      // The grid entry is one rendered result when it contains one listing ID
      // and the standard three-photo carousel.
      const gridEntry = anchor.closest('#__next main [class*="top-grid-small"] > div > div');
      if (gridEntry && hasStandardCardPhotos(gridEntry)) {
        const ids = new Set(
          [...gridEntry.querySelectorAll("a[href]")].map(link => listingId(link.href)).filter(Boolean)
        );
        const ownId = listingId(anchor.href);
        if (ownId) ids.add(ownId);
        if (ids.size === 1) return gridEntry;
      }

      // Similar-app results have a single image and a unique card class.
      const similarCard = anchor.closest(similarCardSelector);
      if (similarCard) return similarCard;

      // Fall back to the standard SS.ge card component if its grid wrapper changes.
      const card = anchor.closest('[class*="sc-2aa716a5-0"]');
      if (card && hasStandardCardPhotos(card)) return card;

      // Generic fallback handles small markup changes while keeping one-ID card bounds.
      let node = anchor;
      let best = null;
      for (let depth = 0; node && node !== document.body && depth < 12; depth += 1, node = node.parentElement) {
        const ids = new Set(
          [...node.querySelectorAll("a[href]")].map(link => listingId(link.href)).filter(Boolean)
        );
        if (node === anchor) {
          const ownId = listingId(anchor.href);
          if (ownId) ids.add(ownId);
        }
        if (ids.size > 1) break;

        const hasStreet = Boolean(node.querySelector('a[href*="/udzravi-qoneba/l?"], p[class*="sc-6e54cb25-4"]'));
        const hasImages = node.querySelectorAll("img[src], img[data-src]").length > 0;
        if (ids.size === 1 && hasStreet && hasImages) best = node;
      }
      return best;
    },

    imageElements(card) {
      const similarCard = card.matches(similarCardSelector) ? card : card.querySelector(similarCardSelector);
      if (similarCard) return [...similarCard.querySelectorAll(similarImageSelector)];

      const photoStrip = card.querySelector(photoStripSelector);
      return photoStrip ? [...photoStrip.querySelectorAll("img")] : [];
    },

    acceptsImageUrl(url) {
      return url.hostname === "static.ss.ge" && /^\/\d{8}\//.test(url.pathname);
    }
  };
})();
