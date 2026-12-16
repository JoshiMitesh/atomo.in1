(function () {
  const NEWS_LIST_ENDPOINTS = [
    "/news/pub_news.json",
    `/api/news?_=${Date.now()}`,

  ];
  let displayedNewsCount = 0;
  let allNewsData = [];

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
      if (!dateString) return "Date not available";
      const date = new Date(dateString);
      if (Number.isNaN(date.getTime())) return "Date not available";
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return "Date not available";
    }
  }

  function sortNewsByDate(newsArray) {
    if (!Array.isArray(newsArray)) return [];
    return [...newsArray].sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      const dateA = new Date(a.date);
      const dateB = new Date(b.date);
      if (Number.isNaN(dateA.getTime()) && Number.isNaN(dateB.getTime())) return 0;
      if (Number.isNaN(dateA.getTime())) return 1;
      if (Number.isNaN(dateB.getTime())) return -1;
      return dateB - dateA;
    });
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

  async function fetchNewsList() {
    for (const url of NEWS_LIST_ENDPOINTS) {
      try {
        const data = await fetchJson(url, url.includes("3007") ? 15000 : 8000);
        if (Array.isArray(data) && data.length) return data;
      } catch (_) {
        // try next source
      }
    }
    return [];
  }

  function displayNewsGrid(newsItems, container, append) {
    if (!append && newsItems.length === 0) {
      container.innerHTML =
        '<div style="grid-column: 1 / -1; text-align: center; padding: 2.5rem;"><p>No recent news available.</p></div>';
      return;
    }

    if (!append) container.innerHTML = "";

    newsItems.forEach((item) => {
      const card = document.createElement("div");
      card.className = "news-card";
      const imageUrls = Array.isArray(item.images) && item.images.length ? item.images : (item.image ? [item.image] : []);
      const imageUrl = imageUrls[0] || "";
      const excerpt =
        (item.linkedinUrl ? "" : item.subtitle) ||
        (item.content ? `${String(item.content).substring(0, 120)}...` : "No content available");

      card.innerHTML = `
        <div class="news-image"${imageUrl ? ` style="background-image: url('${imageUrl}')"` : ""}>
          ${imageUrl ? "" : "<span>News Image</span>"}
        </div>
        <div class="news-content">
          <div class="news-date">${formatDate(item.date)}</div>
          <h3 class="news-card-title">${escapeHtml(item.title)}</h3>
          <p class="news-excerpt">${escapeHtml(excerpt)}</p>
          <a href="/newsroom/article?id=${encodeURIComponent(item.id)}" class="news-read-more">Read More →</a>
        </div>
      `;
      const gallery = card.querySelector(".news-image");
      if (gallery && imageUrls.length > 1) {
        gallery.style.backgroundImage = "none";
        gallery.style.display = "grid";
        gallery.style.gridTemplateColumns = "repeat(2,minmax(0,1fr))";
        gallery.style.gap = "4px";
        gallery.replaceChildren();
        imageUrls.slice(0,4).forEach((src) => { const img=document.createElement("img"); img.src=src; img.alt=""; img.loading="lazy"; img.style.cssText="width:100%;height:100%;min-height:0;aspect-ratio:1;object-fit:cover"; gallery.appendChild(img); });
      }
      container.appendChild(card);
    });
  }

  function loadMoreNews() {
    const gridElement = document.getElementById("news-grid");
    const loadMoreBtn = document.getElementById("load-more-news");
    if (!gridElement || !allNewsData.length) return;

    const recentNews = allNewsData.slice(1);
    const batchSize = 3;
    const nextBatch = recentNews.slice(displayedNewsCount, displayedNewsCount + batchSize);

    if (nextBatch.length === 0) {
      if (loadMoreBtn) loadMoreBtn.style.display = "none";
      return;
    }

    displayNewsGrid(nextBatch, gridElement, true);
    displayedNewsCount += nextBatch.length;

    if (loadMoreBtn && displayedNewsCount >= recentNews.length) {
      loadMoreBtn.style.display = "none";
    }
  }

  async function loadNews() {
    const loadingElement = document.getElementById("news-loading");
    const featuredElement = document.getElementById("featured-news");
    const gridElement = document.getElementById("news-grid");
    const loadMoreBtn = document.getElementById("load-more-news");

    displayedNewsCount = 0;
    allNewsData = [];

    try {
      if (loadingElement) {
        loadingElement.style.display = "block";
        loadingElement.innerHTML =
          '<div class="loading-spinner"></div><p>Loading latest news...</p>';
      }
      if (featuredElement) featuredElement.innerHTML = "";
      if (gridElement) gridElement.innerHTML = "";

      const news = sortNewsByDate(await fetchNewsList());

      if (loadingElement) loadingElement.style.display = "none";

      if (!news.length) {
        if (gridElement) {
          gridElement.innerHTML =
            '<div class="news-empty"><h3>No news available yet</h3><p>Check back later for updates from Atomo Innovation.</p></div>';
        }
        const recentSection = document.querySelector(".news-recent");
        if (recentSection) recentSection.style.display = "none";
        if (loadMoreBtn) loadMoreBtn.style.display = "none";
        return;
      }

      const recentSection = document.querySelector(".news-recent");
      if (recentSection) recentSection.style.display = "";

      allNewsData = news;

      if (featuredElement) {
        const featured = news[0];
        const featuredImages = Array.isArray(featured.images) && featured.images.length ? featured.images : (featured.image ? [featured.image] : []);
        const imageUrl = featuredImages[0] || "";
        const excerpt =
          (featured.linkedinUrl ? "" : featured.subtitle) ||
          (featured.content ? `${String(featured.content).substring(0, 200)}...` : "No content available");

        featuredElement.innerHTML = `
          <div class="featured-card">
            <div class="featured-image"${imageUrl ? ` style="background-image: url('${imageUrl}')"` : ""}>
              ${imageUrl ? "" : "<span>Featured News</span>"}
            </div>
            <div class="featured-content">
              <span class="featured-badge">Featured</span>
              <div class="featured-date">${formatDate(featured.date)}</div>
              <h2 class="featured-title">${escapeHtml(featured.title)}</h2>
              <p class="featured-excerpt">${escapeHtml(excerpt)}</p>
              <a href="/newsroom/article?id=${encodeURIComponent(featured.id)}" class="news-read-more">Read Full Story →</a>
            </div>
          </div>
        `;
        const featuredGallery = featuredElement.querySelector(".featured-image");
        if (featuredGallery && featuredImages.length > 1) {
          featuredGallery.style.backgroundImage = "none";
          featuredGallery.style.display = "grid";
          featuredGallery.style.gridTemplateColumns = "repeat(2,minmax(0,1fr))";
          featuredGallery.style.gap = "4px";
          featuredGallery.replaceChildren();
          featuredImages.slice(0,4).forEach((src) => { const img=document.createElement("img"); img.src=src; img.alt=""; img.loading="lazy"; img.style.cssText="width:100%;height:100%;min-height:0;aspect-ratio:1;object-fit:cover"; featuredGallery.appendChild(img); });
        }
      }

      if (gridElement) {
        if (news.length > 1) {
          const recentNews = news.slice(1);
          const initialBatchSize = 6;
          displayNewsGrid(recentNews.slice(0, initialBatchSize), gridElement, false);
          displayedNewsCount = Math.min(initialBatchSize, recentNews.length);

          if (loadMoreBtn) {
            loadMoreBtn.style.display = recentNews.length > initialBatchSize ? "block" : "none";
            loadMoreBtn.onclick = loadMoreNews;
          }
        } else {
          if (recentSection) recentSection.style.display = "none";
          if (loadMoreBtn) loadMoreBtn.style.display = "none";
        }
      }
    } catch (error) {
      if (loadingElement) loadingElement.style.display = "none";
      if (gridElement) {
        gridElement.innerHTML = `
          <div class="news-empty">
            <h3>Unable to load news</h3>
            <p>Please check your connection and try again.</p>
            <button type="button" class="more-news-btn" id="news-retry-btn">Retry</button>
            <p style="margin-top: 0.75rem; font-size: 0.9rem;">Error: ${escapeHtml(error.message)}</p>
          </div>
        `;
        const retryBtn = document.getElementById("news-retry-btn");
        if (retryBtn) retryBtn.addEventListener("click", loadNews);
      }
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (document.querySelector(".newsroom-page")) loadNews();
  });
})();
