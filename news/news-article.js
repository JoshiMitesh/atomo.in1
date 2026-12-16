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
    const escape = (value) => escapeHtml(value).replace(/\\r?\\n/g, "<br>");
    if (isLinkedIn) {
      let text = String(content).replace(/\\s+/g, " ").trim();
      let hashtags = "";
      const hashtagMatch = text.match(/((?:\\s*#[\\p{L}\\p{N}_]+)+)\\s*$/u);
      if (hashtagMatch) {
        hashtags = hashtagMatch[1].trim();
        text = text.slice(0, hashtagMatch.index).trim();
      }

      let affiliations = "";
      const affiliationMatch = text.match(/\\s((?:GTU Ventures|i-Hub Gujarat|PDEU Innovation|GUSEC|TiE Ahmedabad|RK University|Gujarat State Electronics Mission)[\\s\\S]*)$/i);
      if (affiliationMatch) {
        affiliations = affiliationMatch[1].trim();
        text = text.slice(0, affiliationMatch.index).trim();
      }

      const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
      const paragraphs = [];
      let current = [];
      let length = 0;
      for (const raw of sentences) {
        const sentence = raw.trim();
        if (!sentence) continue;
        if (current.length && (current.length >= 2 || length + sentence.length > 260)) {
          paragraphs.push(current.join(" "));
          current = [];
          length = 0;
        }
        current.push(sentence);
        length += sentence.length;
      }
      if (current.length) paragraphs.push(current.join(" "));

      let html = paragraphs.map((part) => "<p>" + escape(part) + "</p>").join("");
      if (affiliations) html += '<p class="linkedin-affiliations">' + escape(affiliations) + "</p>";
      if (hashtags) html += '<p class="linkedin-hashtags">' + escape(hashtags) + "</p>";
      return html;
    }

    const blocks = String(content).split(/\\r?\\n\\r?\\n+/).map((part) => part.trim()).filter(Boolean);
    return blocks.map((block) => "<p>" + escape(block) + "</p>").join("");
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

      const articleImages = Array.isArray(newsItem.images) && newsItem.images.length ? newsItem.images : (newsItem.image ? [newsItem.image] : []);
      if (articleImages.length) {
        articleHtml += `<div class="article-image-gallery" style="display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;width:100%;margin:24px 0 30px;align-items:start">${articleImages.map((src,index)=>`<img src="${escapeHtml(src)}" alt="${escapeHtml(newsItem.title)} photo ${index+1}" loading="lazy" style="display:block!important;width:100%!important;height:220px!important;max-width:100%!important;object-fit:cover!important;border-radius:10px">`).join("")}</div>`;
      }

      articleHtml += `
        <div class="article-content">${formatArticleContent(newsItem.content, Boolean(newsItem.linkedinUrl))}</div>
      `;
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
