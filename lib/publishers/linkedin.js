function decode(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function meta(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const property = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (property?.toLowerCase() !== key.toLowerCase()) continue;
    const content = tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return "";
}

function clean(value) {
  return decode(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ").trim();
}

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("LinkedIn page is too large to import.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error("LinkedIn page is too large to import.");
  return bytes;
}

async function fetchLinkedInPost(rawUrl) {
  let url;
  try { url = new URL(String(rawUrl || "").trim()); } catch { throw new Error("Paste a valid public LinkedIn post URL."); }
  if (url.protocol !== "https:" || !["linkedin.com", "www.linkedin.com"].includes(url.hostname.toLowerCase()) ||
      !url.pathname.includes("/posts/") || !/(?:activity|share|ugcPost)-\d+/i.test(decodeURIComponent(url.pathname))) {
    throw new Error("Use a public individual LinkedIn post URL (linkedin.com/posts/...).");
  }
  url.search = "";
  url.hash = "";
  let response;
  try {
    response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: {
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "accept": "text/html,application/xhtml+xml"
      }
    });
  } catch {
    throw new Error("LinkedIn could not be reached. Try again or use the LinkedIn embed.");
  }
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location") || "";
    let next;
    try { next = new URL(location, url); } catch { throw new Error("LinkedIn redirected to an unsupported page."); }
    if (next.protocol !== "https:" || !["linkedin.com", "www.linkedin.com"].includes(next.hostname.toLowerCase())) {
      throw new Error("LinkedIn redirected outside linkedin.com; import was stopped.");
    }
    url = next;
    try {
      response = await fetch(url, {
        redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36", "accept": "text/html,application/xhtml+xml" }
      });
    } catch { throw new Error("LinkedIn redirected to a page that could not be loaded."); }
  }
  if (!response.ok || !String(response.headers.get("content-type") || "").includes("text/html")) {
    throw new Error("LinkedIn did not provide public post details. The post may require login or block automated access.");
  }
  const page = (await readLimited(response, 4 * 1024 * 1024)).toString("utf8");
  const titleRaw = meta(page, "og:title") || (page.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  let description = decode(meta(page, "og:description") || meta(page, "description"));
  description = description.replace(/^.*?\s+on LinkedIn:\s*/i, "").replace(/\s*\|\s*LinkedIn\s*$/i, "").replace(/\\n/g, "\n").replace(/\\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").trim();
  description = description.replace(/\bhashtag#([\\p{L}\\p{N}_]+)/gu, "#$1");
  const pageTitle = clean(titleRaw).replace(/\s*\|\s*LinkedIn\s*$/i, "");
  const title = (pageTitle.split(/:\s+/).slice(-1)[0] || "").slice(0, 200);
  if (!description || description.length < 20) {
    throw new Error("LinkedIn allowed the page to load but did not expose its post text. This post cannot be auto-filled without LinkedIn API access.");
  }
  const headline = description.split(/(?<=[.!?])\s+/)[0].slice(0, 110) || title || "LinkedIn update";
  const imageUrls = new Set();
  const addImageUrl = (candidate) => {
    if (!candidate) return;
    try {
      const imageUrl = new URL(String(candidate).replace(/\\u002F/gi, "/").replace(/\\\//g, "/"));
      const imagePath = imageUrl.pathname.toLowerCase();
      if (imageUrl.protocol === "https:" &&
          imageUrl.hostname.toLowerCase().endsWith(".licdn.com") &&
          !/(?:profile|displayphoto|headshot|company-logo|companylogo|profile-displayphoto)/i.test(imagePath)) {
        imageUrls.add(imageUrl.href);
      }
    } catch {}
  };

  // Restrict photo extraction to the individual LinkedIn activity card.
  const activityId = decodeURIComponent(url.pathname).match(/(?:activity|share|ugcPost)-(\d+)/i)?.[1];
  const activityUrn = activityId ? new RegExp("urn:li:(?:activity|share|ugcPost):" + activityId) : null;
  const normalizedPage = page.replace(/\\u002F/gi, "/").replace(/\\\\\//g, "/").replace(/&amp;/gi, "&");
  const activityIndex = activityUrn ? normalizedPage.search(activityUrn) : -1;
  if (activityIndex >= 0) {
    const articleStart = normalizedPage.lastIndexOf("<article", activityIndex);
    const articleEnd = articleStart >= 0 ? normalizedPage.indexOf("</article>", activityIndex) : -1;
    const postMarkup = articleStart >= 0 && articleEnd > activityIndex ? normalizedPage.slice(articleStart, articleEnd + 10) : "";
    for (const tag of postMarkup.match(/<img\b[^>]*>/gi) || []) {
      for (const attr of ["src", "data-delayed-url", "data-ghost-url"]) {
        const attrPattern = new RegExp(attr + "\\s*=\\s*[\"']([^\"']+)[\"']", "i");
        const value = tag.match(attrPattern)?.[1];
        addImageUrl(value);
      }
      const srcset = tag.match(/srcset\s*=\s*["']([^"']+)["']/i)?.[1] || "";
      for (const candidate of srcset.split(",")) addImageUrl(candidate.trim().split(/\s+/)[0]);
    }
  }
  const imageDataList = [];
  for (const imageUrl of [...imageUrls].slice(0, 12)) {
    try {
      const imageResponse = await fetch(imageUrl, { redirect: "error", signal: AbortSignal.timeout(8000) });
      const type = imageResponse.headers.get("content-type") || "";
      if (!imageResponse.ok || !/^image\/(jpeg|png|gif|webp)$/i.test(type)) continue;
      const bytes = await readLimited(imageResponse, 5 * 1024 * 1024);
      imageDataList.push("data:" + type.split(";")[0] + ";base64," + bytes.toString("base64"));
    } catch {}
  }
  const result = {
    title: headline,
    subtitle: "",
    content: description.slice(0, 100000),
    date: (meta(page, "article:published_time") || meta(page, "og:updated_time") || "").slice(0, 10),
    imageDataList,
    imageData: imageDataList[0] || null
  };
  return result;
}

module.exports = { fetchLinkedInPost };
