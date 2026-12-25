(() => {
  const normalizeText = node => (node?.innerText || "").replace(/\s+/gu, " ").trim().toLocaleLowerCase();
  const photoStripSelector = '[class*="sc-9c1f3842-5"]';
  const similarCardSelector = '[class*="similar-app-item-"]';
  const similarPhotoContainerSelector = '[class*="sc-2aa716a5-24"], [class*="sc-fa4802c8-24"]';

  function listingIdFromHref(href) {
    try {
      return new URL(href, location.href).pathname.match(/(?:^|[-/])(\d{6,})(?:[-/]|$)/)?.[1] || null;
    } catch {
      return null;
    }
  }

  function listingIdsWithin(node) {
    const ids = new Set(
      [...node.querySelectorAll("a[href]")].map(anchor => listingIdFromHref(anchor.href)).filter(Boolean)
    );
    const similarCards = [
      ...(node.matches?.(similarCardSelector) ? [node] : []),
      ...node.querySelectorAll(similarCardSelector)
    ];
    similarCards.forEach(card => {
      const id = String(card.className).match(/(?:^|\s)similar-app-item-(\d+)(?:\s|$)/)?.[1];
      if (id) ids.add(id);
    });
    return ids;
  }

  function hasStandardCardPhotos(node) {
    return Boolean(node.querySelector(`${photoStripSelector} img[src], ${photoStripSelector} img[data-src]`));
  }

  globalThis.ListlySiteAdapter = {
    name: "SS.ge",
    requiredPhotoMatches: 1,
    cropBottomFraction: 0.1,
    logFirstImageUrls: true,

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
        const ids = listingIdsWithin(gridEntry);
        const ownId = listingId(anchor.href);
        if (ownId) ids.add(ownId);
        if (ids.size === 1) return gridEntry;
      }

      // Similar-app results have a single image and a unique card class.
      const similarCard = anchor.closest(similarCardSelector);
      if (similarCard) return similarCard;

      // Fall back to the standard SS.ge card component if its grid wrapper changes.
      const card = anchor.closest('[class*="sc-2aa716a5-0"]');
      if (card && hasStandardCardPhotos(card)) {
        const ids = listingIdsWithin(card);
        const ownId = listingId(anchor.href);
        if (ownId) ids.add(ownId);
        if (ids.size === 1) return card;
      }

      // Generic fallback handles small markup changes while keeping one-ID card bounds.
      let node = anchor;
      let best = null;
      for (let depth = 0; node && node !== document.body && depth < 12; depth += 1, node = node.parentElement) {
        const ids = listingIdsWithin(node);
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

    discoverListings() {
      return [...document.querySelectorAll(similarCardSelector)].flatMap(card => {
        const id = card.className.match(/(?:^|\s)similar-app-item-(\d+)(?:\s|$)/)?.[1];
        if (!id) return [];
        const link = [...card.querySelectorAll("a[href]")].find(anchor => listingIdFromHref(anchor.href) === id);
        return [{ card, id, url: link?.href || "" }];
      });
    },

    imageElements(card) {
      const similarCard = card.matches(similarCardSelector) ? card : card.querySelector(similarCardSelector);
      if (similarCard) {
        const photoContainer = similarCard.querySelector(similarPhotoContainerSelector);
        const photo = photoContainer?.querySelector(":scope > img")
          || [...(photoContainer?.querySelectorAll("img") || [])].find(image => {
            try {
              return this.acceptsImageUrl(new URL(image.currentSrc || image.src || image.dataset.src, location.href));
            } catch {
              return false;
            }
          });
        return photo ? [photo] : [];
      }

      const photoStrip = card.querySelector(photoStripSelector);
      return photoStrip ? [...photoStrip.querySelectorAll("img")] : [];
    },

    duplicatePriority(listing) {
      const isSimilarApp = listing.card.matches(similarCardSelector)
        || Boolean(listing.card.querySelector(similarCardSelector));
      if (isSimilarApp) return 0;
      return listing.imageUrls.length >= 3 ? 1 : 0;
    },

    hideTarget(card) {
      const similarCard = card.matches(similarCardSelector) ? card : card.querySelector(similarCardSelector);
      if (!similarCard) return card;
      return similarCard.closest('[class*="sc-fa4802c8-30"]') || similarCard;
    },

    elementsToRemove() {
      return [...document.querySelectorAll(
        'div[id*="creative"], [id^="adoceanadvertline"], [class*="listing-banner"], [class*="listingBanner"], div[class~="sc-97a26d4b-0"]'
      )];
    },

    applyLayoutChanges() {
      const urgentBlocks = [...document.querySelectorAll(".urgent-block")];
      const asideExists = document.querySelector("aside, .aside, #aside");
      if (asideExists) {
        urgentBlocks.forEach(block => block.remove());
        return;
      }

      const results = document.querySelector(
        '#__next > div > main > div.sc-b6848278-0.sc-cffb960a-0.bHUAuV.dwqvaT.sc-b6848278-0.sc-d15138e3-0.bHUAuV.kCA-Dbk'
      );
      const pagination = results?.querySelector(':scope > div.sc-d7c48778-0.kYcjQo');
      const [urgentBlock] = urgentBlocks;
      urgentBlocks.slice(1).forEach(block => block.remove());
      if (results && pagination && urgentBlock
        && (urgentBlock.parentElement !== results || pagination.nextElementSibling !== urgentBlock)) {
        pagination.after(urgentBlock);
      }
    },

    acceptsImageUrl(url) {
      return url.hostname === "static.ss.ge" && /^\/\d{8}\//.test(url.pathname);
    }
  };
})();
