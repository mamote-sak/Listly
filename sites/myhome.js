(() => {
  const normalizeText = node => (node?.innerText || "").replace(/\s+/gu, " ").trim().toLocaleLowerCase();

  globalThis.ListlySiteAdapter = {
    name: "Myhome.ge",
    requiredPhotoMatches: 2,
    cropBottomFraction: 0,
    logFirstImageUrls: false,

    extractDetails(card) {
      const address = normalizeText(card.querySelector('[class*="statement-card-street-"]'));
      const values = [...card.querySelectorAll('[class*="facilities-"]')]
        .map(normalizeText)
        .filter(Boolean);
      const [area = "", rooms = "", floor = "", bedrooms = ""] = values;
      return { address, area, rooms, bedrooms, floor };
    },

    findCard(anchor, listingId) {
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

        const hasStreet = Boolean(node.querySelector('[class*="statement-card-street-"]'));
        const hasImages = node.querySelectorAll("img[src], img[data-src]").length > 0;
        if (ids.size === 1 && hasStreet && hasImages) best = node;
      }
      return best;
    },

    imageElements(card) {
      return [...card.querySelectorAll("img")];
    },

    acceptsImageUrl(url) {
      return url.hostname === "static-api-statements.tnet.ge" && /\/statements\//i.test(url.pathname);
    },

    elementsToRemove() {
      const contentBanners = [...document.querySelectorAll(".contentBanner")].map(banner =>
        banner.closest("div.order-1.col-span-1") || banner
      );
      const footerBanners = [...document.querySelectorAll('.ado-banner[data-title="AdoFooter"]')];
      return [...new Set([...contentBanners, ...footerBanners])];
    }
  };
})();
