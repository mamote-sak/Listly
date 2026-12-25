const imageCache = new Map();
const allowedHosts = new Set(["static-api-statements.tnet.ge", "static.ss.ge"]);
const maxImageBytes = 2 * 1024 * 1024;

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "listly-fetch-image") return;

  let url;
  try {
    url = new URL(message.url);
    const isMyhomeImage = url.hostname === "static-api-statements.tnet.ge" && url.pathname.includes("/statements/");
    const isSsImage = url.hostname === "static.ss.ge" && /^\/\d{8}\//.test(url.pathname);
    if (url.protocol !== "https:" || !allowedHosts.has(url.hostname) || !(isMyhomeImage || isSsImage)) {
      throw new Error("Image URL is outside Listly's allowed listing image hosts");
    }
  } catch (error) {
    sendResponse({ ok: false, error: error.message });
    return false;
  }

  const key = url.href;
  if (!imageCache.has(key)) {
    imageCache.set(key, fetch(key, { credentials: "omit" }).then(async response => {
      if (!response.ok) throw new Error(`Image request failed (${response.status})`);
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.startsWith("image/")) throw new Error("Response is not an image");
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > maxImageBytes) throw new Error("Image exceeds size limit");
      return { base64: toBase64(new Uint8Array(buffer)), contentType };
    }).catch(error => {
      imageCache.delete(key);
      throw error;
    }));
  }

  imageCache.get(key).then(result => sendResponse({ ok: true, ...result }))
    .catch(error => sendResponse({ ok: false, error: error.message }));
  return true;
});
