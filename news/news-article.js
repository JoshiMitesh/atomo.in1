(function () {
  const NEWS_DETAIL_ENDPOINTS = (id) => [
    `/api/news/${encodeURIComponent(id)}`,

  ];

  function getNewsIdFromUrl() {
    return new URLSearchParams(window.location.search).get("id");
  }

  function escapeHtml(unsafe) {
    if (!unsafe) return "";
    return String(unsafe)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatDate(dateString) {
    try {
      if (!dateString) return "Recent";
      const date = new Date(dateString);
      if (Number.isNaN(date.getTime())) return "Recent";
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return "Recent";
    }
  }

  function formatArticleContent(content, isLinkedIn) {
    if (!content) return "<p>No content available.</p>";
    let blocks = String(content).split(/\r?\n\r?\n+/).map((part) => part.trim()).filter(Boolean);
    if (isLinkedIn && blocks.length === 1) {
      const sentences = blocks[0].split(/(?<=[.!?])\s+/);
      blocks = [];
      let paragraph = "";
      for (const sentence of sentences) {
        if (paragraph && paragraph.length + sentence.length > 360) {
          blocks.push(paragraph);
          paragraph = "";
        }
        paragraph += (paragraph ? " " : "") + sentence;
      }
      if (paragraph) blocks.push(paragraph);
    }
    return blocks.map((block) => \`<p>\${escapeHtml(block).replace(/\r?\n/g, "<br>")}</p>\`).join("");
  }

  async function fetchJson(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchNewsFromStaticList(id) {
    const sources = ["/news/pub_news.json", "/api/news"];
    for (const url of sources) {
      try {
        const data = await fetchJson(url, url.includes("3007") ? 15000 : 8000);
        if (!Array.isArray(data)) continue;
        const item = data.find((entry) => String(entry.id) === String(id));
        if (item) return item;
      } catch (_) {
        // try next source
      }
    }
    return null;
  }

  async function fetchNewsItem(id) {
    const fromStatic = await fetchNewsFromStaticList(id);
    if (fromStatic) return fromStatic;

    for (const url of NEWS_DETAIL_ENDPOINTS(id)) {
      try {
        return await fetchJson(url, url.includes("3007") ? 15000 : 8000);
      } catch (_) {
        // try next source
      }
    }
    throw new Error("News article not found");
  }

  async function loadNewsArticle() {
    const newsId = getNewsIdFromUrl();
    const container = document.getElementById("article-content");
    if (!container) return;

    if (!newsId) {
      container.innerHTML = `
        <div class="error-state">
          <h2>Article Not Found</h2>
          <p>No article ID provided in the URL.</p>
          <a href="/newsroom" class="nav-button">Back to Newsroom</a>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="loading-state">
        <div class="loading-spinner"></div>
        <p>Loading article...</p>
      </div>
    `;

    try {
      const newsItem = await fetchNewsItem(newsId);
      document.title = `${newsItem.title} | Atomo Newsroom`;

      let articleHtml = `
        <div class="article-header">
          <div class="article-date">${formatDate(newsItem.date)}</div>
          <h1 class="article-title">${escapeHtml(newsItem.title)}</h1>
      `;

      if (newsItem.subtitle && !newsItem.linkedinUrl) {
        articleHtml += `<p class="article-subtitle">${escapeHtml(newsItem.subtitle)}</p>`;
      }

      articleHtml += "</div>";

      if (newsItem.image) {
        articleHtml += `<img src="${newsItem.image}" alt="${escapeHtml(newsItem.title)}" class="article-image" style="object-fit:contain;max-height:none;height:auto;box-shadow:none">`;
      }

      articleHtml += `
        <div class="article-content">${formatArticleContent(newsItem.content, Boolean(newsItem.linkedinUrl))}</div>
      `;
      if (newsItem.linkedinEmbedUrl && /^https:\/\/www\.linkedin\.com\/embed\/feed\/update\/urn:li:(activity|share|ugcPost):\d+$/.test(newsItem.linkedinEmbedUrl)) {
        articleHtml += `<div class="linkedin-post-embed" style="margin:32px 0"><iframe title="Original LinkedIn post" src="${newsItem.linkedinEmbedUrl}" width="100%" height="620" frameborder="0" allowfullscreen loading="lazy" style="border:0;border-radius:10px"></iframe><p style="text-align:center;font-size:13px"><a href="${escapeHtml(newsItem.linkedinUrl)}" target="_blank" rel="noopener noreferrer">View original post on LinkedIn</a></p></div>`;
      }
      articleHtml += `
        <div class="article-navigation">
          <a href="/newsroom" class="back-link">← Back to Newsroom</a>
        </div>
      `;

      container.innerHTML = articleHtml;
    } catch (error) {
      container.innerHTML = `
        <div class="error-state">
          <h2>Unable to Load Article</h2>
          <p>Sorry, we couldn't load the news article. Please try again.</p>
          <button type="button" class="retry-button" id="news-article-retry">Retry</button>
          <br><br>
          <a href="/newsroom" class="nav-button">Back to Newsroom</a>
          <p style="margin-top: 0.75rem; font-size: 0.9rem; color: #64748b;">Error: ${escapeHtml(error.message)}</p>
        </div>
      `;
      const retryBtn = document.getElementById("news-article-retry");
      if (retryBtn) retryBtn.addEventListener("click", loadNewsArticle);
    }
  }

  document.addEventListener("DOMContentLoaded", loadNewsArticle);
})();
