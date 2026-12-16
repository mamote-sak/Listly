(() => {
  const hiddenClass = "myhome-unique-results-hidden";
  const logPrefix = "[Myhome deduper]";
  const idPattern = /(?:^|[-/])(\d{6,})(?:[-/]|$)/;
  const dctCos = Array.from({ length: 8 }, (_, frequency) =>
    Array.from({ length: 32 }, (_, position) => Math.cos(((2 * position + 1) * frequency * Math.PI) / 64))
  );
  const imageHashes = new Map();
  let lastLoggedSnapshot = null;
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

  function normalizedText(node) {
    return (node?.innerText || "").replace(/\s+/gu, " ").trim().toLocaleLowerCase();
  }

  function extractListingDetails(card) {
    const address = normalizedText(card.querySelector('[class*="statement-card-street-"]'));
    const values = [...card.querySelectorAll('[class*="facilities-"]')]
      .map(normalizedText)
      .filter(Boolean);
    const [area = "", rooms = "", floor = "", bedrooms = ""] = values;
    return { address, area, rooms, bedrooms, floor };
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

  function findCard(anchor) {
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
      const hasImages = node.querySelectorAll('img[src], img[data-src]').length > 0;
      if (ids.size === 1 && hasStreet && hasImages) best = node;
    }
    return best;
  }

  function imageUrls(card) {
    return [...new Set([...card.querySelectorAll("img")]
      .map(img => img.currentSrc || img.src || img.dataset.src)
      .filter(src => {
        try {
          const url = new URL(src, location.href);
          return url.hostname === "static-api-statements.tnet.ge" && /\/statements\//i.test(url.pathname);
        } catch {
          return false;
        }
      }))];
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

  function perceptualHashes(blob) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        try {
          const width = image.naturalWidth;
          const height = image.naturalHeight;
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
              top * height,
              cropWidth * width,
              cropHeight * height,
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
        const response = await chrome.runtime.sendMessage({ type: "myhome-fetch-image", url });
        if (!response?.ok || !response.base64) throw new Error(response?.error || "Image fetch failed");
        const binary = atob(response.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return perceptualHashes(new Blob([bytes], { type: response.contentType || "image/webp" }));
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
    const rightUrls = new Set(right.imageUrls.map(normalizedImageUrl));
    let exactMatches = 0;
    for (const url of left.imageUrls) {
      if (rightUrls.has(normalizedImageUrl(url))) exactMatches += 1;
    }
    if (exactMatches >= 2) return true;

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
    if (matches >= 2) return true;
    return left.hashes.length === 1 && right.hashes.length === 1 && pairs[0]?.distance <= 5;
  }

  async function makeListing(anchor, card) {
    const urls = imageUrls(card);
    const hashes = await Promise.all(urls.map(url => hashImage(url).catch(() => null)));
    return {
      anchor,
      card,
      id: listingId(anchor.href),
      url: anchor.href,
      details: extractListingDetails(card),
      price: extractPrice(card),
      imageUrls: urls,
      hashes: hashes.filter(hash => hash !== null)
    };
  }

  async function scan() {
    const version = ++scanVersion;
    const anchorsByCard = new Map();
    for (const anchor of document.querySelectorAll("a[href]")) {
      if (!listingId(anchor.href)) continue;
      const card = findCard(anchor);
      if (card && !anchorsByCard.has(card)) anchorsByCard.set(card, anchor);
    }

    const anchors = [...anchorsByCard.entries()];
    const listings = [];
    const concurrency = 8;
    for (let offset = 0; offset < anchors.length; offset += concurrency) {
      const batch = anchors.slice(offset, offset + concurrency);
      listings.push(...await Promise.all(batch.map(([card, anchor]) => makeListing(anchor, card))));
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
        if (isCheaper(listings[index], listings[winnerIndex])) winnerIndex = index;
      }
      visible.push(listings[winnerIndex]);
      indexes.forEach(index => {
        if (index !== winnerIndex) hidden.add(listings[index].card);
      });
    }
    visible.sort((left, right) => listings.indexOf(left) - listings.indexOf(right));

    document.querySelectorAll(`.${hiddenClass}`).forEach(card => {
      if (!hidden.has(card)) card.classList.remove(hiddenClass);
    });
    hidden.forEach(card => card.classList.add(hiddenClass));

    const rows = visible.map(({ id, url, details, price }) => ({
      listingId: id,
      url,
      price: price ? `${price.amount} ${price.currency}` : "",
      ...details
    }));
    const snapshot = JSON.stringify(rows);
    if (snapshot !== lastLoggedSnapshot) {
      lastLoggedSnapshot = snapshot;
      console.groupCollapsed(`${logPrefix} Visible listings (${rows.length})`);
      console.table(rows);
      console.groupEnd();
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
  scan().catch(() => {});
})();
