(() => {
  const site = globalThis.ListlySiteAdapter;
  if (!site) return;

  const hiddenClass = "listly-duplicate-hidden";
  const idPattern = /(?:^|[-/])(\d{6,})(?:[-/]|$)/;
  const dctCos = Array.from({ length: 8 }, (_, frequency) =>
    Array.from({ length: 32 }, (_, position) => Math.cos(((2 * position + 1) * frequency * Math.PI) / 64))
  );
  const imageHashes = new Map();
  let lastSiteImageSnapshot = null;
  let scanVersion = 0;
  let scheduled = false;

  function listingId(href) {
    try {
      const url = new URL(href, location.href);
      return url.pathname.match(idPattern)?.[1] || url.searchParams.get("id");
    } catch {
      return null;
    }
  }

  function removeSiteElements() {
    for (const element of site.elementsToRemove?.() || []) element.remove();
    site.applyLayoutChanges?.();
  }

  function extractPrice(card) {
    const text = card.innerText || "";
    const match = text.match(/(?:^|\D)(\d[\d\s,.'’]*\d|\d)\s*(₾|ლარი|GEL|\$|USD|€|EUR)|(?:₾|\$|€)\s*(\d[\d\s,.'’]*\d|\d)/iu);
    if (!match) return null;

    const amountText = match[1] || match[3];
    const currencyText = match[2] || match[0].match(/₾|ლარი|GEL|\$|USD|€|EUR/iu)?.[0];
    const amount = Number(amountText.replace(/[\s,.'’]/g, ""));
    if (!Number.isFinite(amount) || !currencyText) return null;
    const currency = /₾|ლარი|GEL/iu.test(currencyText) ? "GEL"
      : /\$|USD/iu.test(currencyText) ? "USD"
      : "EUR";
    return { amount, currency };
  }

  function isCheaper(candidate, current) {
    if (candidate.price && !current.price) return true;
    if (!candidate.price || !current.price) return false;
    // Search result pages normally use one selected currency. Avoid comparing
    // unlike currencies by their raw numeric amounts if the user mixes them.
    if (candidate.price.currency !== current.price.currency) return false;
    return candidate.price.amount < current.price.amount;
  }

  function preferredDuplicateCandidate(candidate, current) {
    const candidatePriority = site.duplicatePriority?.(candidate) || 0;
    const currentPriority = site.duplicatePriority?.(current) || 0;
    if (candidatePriority !== currentPriority) return candidatePriority > currentPriority;
    return isCheaper(candidate, current);
  }

  function imageUrls(card) {
    return [...new Set(site.imageElements(card)
      .map(image => image.currentSrc || image.src || image.dataset.src || image.dataset.lazySrc)
      .map(src => {
        try {
          const url = new URL(src, location.href);
          return site.acceptsImageUrl(url) ? url.href : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean))];
  }

  function normalizedImageUrl(src) {
    try {
      const url = new URL(src, location.href);
      url.search = "";
      url.hash = "";
      return url.href;
    } catch {
      return src;
    }
  }

  function perceptualHashes(blob, cropBottomFraction = 0) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        try {
          const width = image.naturalWidth;
          const height = image.naturalHeight;
          const comparisonHeight = height * (1 - cropBottomFraction);
          const crops = [
            [0, 0, 1, 1],
            [0.1, 0.1, 0.8, 0.8],
            [0, 0, 0.7, 0.7],
            [0.3, 0, 0.7, 0.7],
            [0, 0.3, 0.7, 0.7],
            [0.3, 0.3, 0.7, 0.7]
          ];
          const hashes = crops.map(([left, top, cropWidth, cropHeight]) => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 32;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context.drawImage(
              image,
              left * width,
              top * comparisonHeight,
              cropWidth * width,
              cropHeight * comparisonHeight,
              0,
              0,
              32,
              32
            );
            const pixels = context.getImageData(0, 0, 32, 32).data;
            const gray = new Float64Array(1024);
            for (let i = 0; i < gray.length; i += 1) {
              const offset = i * 4;
              gray[i] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
            }

            const coefficients = [];
            for (let v = 0; v < 8; v += 1) {
              for (let u = 0; u < 8; u += 1) {
                let sum = 0;
                for (let y = 0; y < 32; y += 1) {
                  for (let x = 0; x < 32; x += 1) {
                    sum += gray[y * 32 + x] * dctCos[u][x] * dctCos[v][y];
                  }
                }
                coefficients.push(sum);
              }
            }
            const sorted = coefficients.slice(1).sort((a, b) => a - b);
            const median = sorted[Math.floor(sorted.length / 2)];
            let hash = 0n;
            coefficients.forEach((value, index) => {
              if (index > 0 && value > median) hash |= 1n << BigInt(index - 1);
            });
            return hash;
          });
          resolve(hashes);
        } catch (error) {
          reject(error);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not decode listing image"));
      };
      image.src = objectUrl;
    });
  }

  async function hashImage(url) {
    if (!imageHashes.has(url)) {
      imageHashes.set(url, (async () => {
        const response = await chrome.runtime.sendMessage({ type: "listly-fetch-image", url });
        if (!response?.ok || !response.base64) throw new Error(response?.error || "Image fetch failed");
        const binary = atob(response.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return perceptualHashes(
          new Blob([bytes], { type: response.contentType || "image/webp" }),
          site.cropBottomFraction || 0
        );
      })().catch(error => {
        imageHashes.delete(url);
        throw error;
      }));
    }
    return imageHashes.get(url);
  }

  function hammingDistance(left, right) {
    let value = left ^ right;
    let count = 0;
    while (value) {
      value &= value - 1n;
      count += 1;
    }
    return count;
  }

  function imagesMatch(left, right) {
    const requiredMatches = site.requiredPhotoMatches;
    const rightUrls = new Set(right.imageUrls.map(normalizedImageUrl));
    let exactMatches = 0;
    for (const url of left.imageUrls) {
      if (rightUrls.has(normalizedImageUrl(url))) exactMatches += 1;
    }
    if (exactMatches >= requiredMatches) return true;

    const pairs = [];
    left.hashes.forEach((leftVariants, leftIndex) => {
      right.hashes.forEach((rightVariants, rightIndex) => {
        let distance = Infinity;
        leftVariants.forEach(leftHash => {
          rightVariants.forEach(rightHash => {
            distance = Math.min(distance, hammingDistance(leftHash, rightHash));
          });
        });
        if (distance <= 9) pairs.push({ leftIndex, rightIndex, distance });
      });
    });
    pairs.sort((a, b) => a.distance - b.distance);

    const usedLeft = new Set();
    const usedRight = new Set();
    let matches = 0;
    for (const pair of pairs) {
      if (usedLeft.has(pair.leftIndex) || usedRight.has(pair.rightIndex)) continue;
      usedLeft.add(pair.leftIndex);
      usedRight.add(pair.rightIndex);
      matches += 1;
    }
    if (matches >= requiredMatches) return true;
    return left.hashes.length === 1 && right.hashes.length === 1 && pairs[0]?.distance <= 5;
  }

  async function makeListing(entry) {
    const { card } = entry;
    const urls = imageUrls(card);
    const hashResults = await Promise.all(urls.map(url => hashImage(url).catch(() => null)));
    const comparedImageUrls = urls.filter((_, index) => hashResults[index] !== null);
    return {
      card,
      hideTarget: site.hideTarget?.(card) || card,
      id: entry.id,
      url: entry.url || "",
      details: site.extractDetails(card),
      price: extractPrice(card),
      imageUrls: urls,
      comparedImageUrls,
      hashes: hashResults.filter(hash => hash !== null)
    };
  }

  async function scan() {
    removeSiteElements();
    const version = ++scanVersion;
    const entriesByCard = new Map();
    for (const anchor of document.querySelectorAll("a[href]")) {
      if (!listingId(anchor.href)) continue;
      const card = site.findCard(anchor, listingId);
      if (card && !entriesByCard.has(card)) {
        entriesByCard.set(card, { card, id: listingId(anchor.href), url: anchor.href });
      }
    }
    for (const entry of site.discoverListings?.() || []) {
      if (entry.card && entry.id && !entriesByCard.has(entry.card)) entriesByCard.set(entry.card, entry);
    }

    const discoveredEntries = [...entriesByCard.values()];
    // Some SS.ge similar-app cards are nested inside another rendering of the
    // same listing. Keep the inner card as the representative so hiding the
    // outer duplicate cannot also hide its surviving child.
    const entries = discoveredEntries.filter(entry => !discoveredEntries.some(other =>
      other !== entry
      && other.id === entry.id
      && entry.card.contains(other.card)
    ));
    const listings = [];
    const concurrency = 8;
    for (let offset = 0; offset < entries.length; offset += concurrency) {
      const batch = entries.slice(offset, offset + concurrency);
      listings.push(...await Promise.all(batch.map(makeListing)));
    }
    if (version !== scanVersion) return;

    const parents = listings.map((_, index) => index);
    function find(index) {
      if (parents[index] !== index) parents[index] = find(parents[index]);
      return parents[index];
    }
    function unite(left, right) {
      const leftRoot = find(left);
      const rightRoot = find(right);
      if (leftRoot !== rightRoot) parents[rightRoot] = leftRoot;
    }

    for (let left = 0; left < listings.length; left += 1) {
      if (!listings[left].imageUrls.length && !listings[left].hashes.length) continue;
      for (let right = left + 1; right < listings.length; right += 1) {
        if (!listings[right].imageUrls.length && !listings[right].hashes.length) continue;
        if (imagesMatch(listings[left], listings[right])) unite(left, right);
      }
    }

    const groups = new Map();
    listings.forEach((listing, index) => {
      const root = find(index);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(index);
    });

    const hidden = new Set();
    const visible = [];
    for (const indexes of groups.values()) {
      let winnerIndex = indexes[0];
      for (const index of indexes.slice(1)) {
        if (preferredDuplicateCandidate(listings[index], listings[winnerIndex])) winnerIndex = index;
      }
      visible.push(listings[winnerIndex]);
      indexes.forEach(index => {
        if (index !== winnerIndex) hidden.add(listings[index].hideTarget);
      });
    }

    const safeHidden = new Set([...hidden].filter(card =>
      !visible.some(listing => card !== listing.hideTarget && card.contains(listing.hideTarget))
    ));

    document.querySelectorAll(`.${hiddenClass}`).forEach(card => {
      if (!safeHidden.has(card)) card.classList.remove(hiddenClass);
    });
    safeHidden.forEach(card => card.classList.add(hiddenClass));

    if (site.logFirstImageUrls) {
      const firstImageUrls = visible.map(({ imageUrls }) => imageUrls[0]).filter(Boolean);
      const imageSnapshot = JSON.stringify(firstImageUrls);
      if (imageSnapshot !== lastSiteImageSnapshot) {
        lastSiteImageSnapshot = imageSnapshot;
        firstImageUrls.forEach(url => console.log(url));
      }
    }

  }

  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan().catch(() => {});
    });
  }

  const style = document.createElement("style");
  style.textContent = `.${hiddenClass} { display: none !important; }`;
  document.documentElement.appendChild(style);

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "data-src"]
  });
  window.addEventListener("resize", scheduleScan);
  scan().catch(() => {});
})();
