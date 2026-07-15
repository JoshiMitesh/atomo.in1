document.addEventListener("DOMContentLoaded", async () => {
  let blogs = [];
  let imageSource = "server";

  function resolveBlogImageUrl(image, source) {
    const value = (image || "default-author.jpg").trim();
    if (/^https?:\/\//i.test(value) || value.startsWith("//")) return value;
    if (value.startsWith("/")) return value;
    if (source === "server") return `/uploads/${value}`;
    return `/assets/${value}`;
  }

  function stripHtml(html) {
    const el = document.createElement("div");
    el.innerHTML = html;
    return el.textContent || el.innerText || "";
  }

  function slugToFilename(slug) {
    return String(slug || "untitled")
      .replace(/["""]/g, "")
      .replace(/['']/g, "")
      .replace(/[^\w.-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 180) || "untitled";
  }

  async function fetchJson(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadBlogs() {
    const sources = [
      "/data/blogs-list.json",
      `/api/blogs?_=${Date.now()}`,
    ];

    for (const url of sources) {
      try {
        const data = await fetchJson(url, 5000);
        if (Array.isArray(data) && data.length) return data;
      } catch {
        // try next source
      }
    }

    imageSource = "fallback";
    try {
      const data = await fetchJson(`https://atomo.in:3001/api/blogs?_=${Date.now()}`, 15000);
      if (Array.isArray(data) && data.length) {
        return data.map(({ content, ...rest }) => rest);
      }
    } catch (err) {
      console.error("Blog fetch failed:", err.message);
    }

    return [];
  }

  blogs = await loadBlogs();

  blogs.sort((a, b) => new Date(b.date) - new Date(a.date));

  const heroCards = document.querySelector("#first-page .cards");
  if (blogs.length > 0 && heroCards) {
    const featured = blogs[0];
    const excerpt = `${stripHtml(featured.content || "").substring(0, 150)}...`;

    const highlightTitle = heroCards.querySelector(".card.highlight .highlight-content h2");
    if (highlightTitle) highlightTitle.textContent = featured.title;

    const highlightSubtitle = heroCards.querySelector(".card.highlight .highlight-content p");
    if (highlightSubtitle) highlightSubtitle.textContent = featured.subtitle || "";

    const infoMeta = heroCards.querySelector(".card.info p");
    if (infoMeta) {
      infoMeta.textContent = `${featured.category} · ${featured.date || new Date().toLocaleDateString()}`;
    }

    const infoTitle = heroCards.querySelector(".card.info h2");
    if (infoTitle) infoTitle.textContent = featured.title;

    const infoExcerpt = heroCards.querySelectorAll(".card.info p")[1];
    if (infoExcerpt) infoExcerpt.textContent = excerpt;

    const infoLink = heroCards.querySelector(".card.info a");
    if (infoLink) infoLink.href = `/resources/blogs/detail?slug=${featured.slug || featured.id}`;

    blogs.splice(0, 1);
  }

  const cardsContainer = document.querySelector("#second-page .cards");
  const showMoreBtn = document.querySelector(".show-more-btn");
  const searchInput = document.querySelector(".search-input");
  const searchButton = document.querySelector(".search-button");

  let visibleCount = 6;
  let activeCategory = "All Insight";
  let searchQuery = "";
  let filteredBlogs = blogs;

  function filterBlogs() {
    let result = blogs;
    if (activeCategory !== "All Insight") {
      result = result.filter((blog) => blog.category === activeCategory);
    }
    if (searchQuery) {
      result = result.filter(
        (blog) =>
          (blog.title?.toLowerCase().includes(searchQuery) ?? false) ||
          (blog.subtitle?.toLowerCase().includes(searchQuery) ?? false) ||
          (blog.content?.toLowerCase().includes(searchQuery) ?? false) ||
          (blog.category?.toLowerCase().includes(searchQuery) ?? false) ||
          (blog.author?.toLowerCase().includes(searchQuery) ?? false),
      );
    }
    return result;
  }

  function renderCards(list) {
    if (!cardsContainer) return;

    cardsContainer.innerHTML = list
      .slice(0, visibleCount)
      .map((blog) => {
        const imageUrl = resolveBlogImageUrl(blog.image, imageSource);
        const excerpt = `${stripHtml(blog.content || "").substring(0, 100)}...`;

        return `
          <div class="card">
              <div class="card-header">
                  <h2>${blog.title}</h2>
              </div>
              <div class="card-body">
                  <p class="category">${blog.category}</p>
                  <h3>${blog.subtitle || ""}</h3>
                  <p>${excerpt}</p>
                  <div class="author">
                      <img src="${imageUrl}"
                           alt="${blog.author || "Author"}"
                           onerror="this.onerror=null;this.src='${resolveBlogImageUrl("default-author.jpg", imageSource)}'">
                      <span>${blog.author || "Anonymous"}<br>${blog.position || "Writer"}</span>
                  </div>
                  <p class="date">${blog.date || new Date().toLocaleDateString()}</p>
                  <a href="/resources/blogs/detail?slug=${blog.slug || blog.id}" class="read-more">Read more →</a>
              </div>
          </div>
      `;
      })
      .join("");

    if (showMoreBtn) {
      showMoreBtn.style.display = visibleCount >= list.length ? "none" : "block";
    }
  }

  function runSearch() {
    searchQuery = searchInput.value.trim().toLowerCase();
    filteredBlogs = filterBlogs();
    visibleCount = 6;
    renderCards(filteredBlogs);
  }

  filteredBlogs = filterBlogs();
  renderCards(filteredBlogs);

  if (showMoreBtn) {
    showMoreBtn.addEventListener("click", () => {
      visibleCount += 3;
      renderCards(filteredBlogs);
    });
  }

  document.querySelectorAll(".category-buttons button").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".category-buttons button").forEach((btn) => btn.classList.remove("active"));
      button.classList.add("active");
      activeCategory = button.textContent;
      filteredBlogs = filterBlogs();
      visibleCount = 6;
      renderCards(filteredBlogs);
    });
  });

  if (searchButton) searchButton.addEventListener("click", runSearch);
  if (searchInput) {
    searchInput.addEventListener("keyup", (event) => {
      if (event.key === "Enter") runSearch();
    });
  }
});
