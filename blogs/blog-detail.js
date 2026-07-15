document.addEventListener("DOMContentLoaded", async () => {
  function resolveBlogImageUrl(image, source) {
    const value = (image || "default-author.jpg").trim();
    if (/^https?:\/\//i.test(value) || value.startsWith("//")) return value;
    if (value.startsWith("/")) return value;
    if (source === "server") return `/uploads/${value}`;
    return `/assets/${value}`;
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

  async function loadBlog(slugOrId) {
    const staticPaths = [
      `/data/blogs/${slugToFilename(slugOrId)}.json`,
      `/data/blogs/${encodeURIComponent(slugOrId)}.json`,
    ];

    for (const url of staticPaths) {
      try {
        const blog = await fetchJson(url, 5000);
        if (blog && blog.title) return { blog, imageSource: "server" };
      } catch {
        // try next path
      }
    }

    try {
      const blog = await fetchJson(`/api/blogs/${encodeURIComponent(slugOrId)}?_=${Date.now()}`, 5000);
      if (blog && blog.title) return { blog, imageSource: "server" };
    } catch {
      // try remote API
    }

    try {
      const blog = await fetchJson(
        `https://atomo.in:3001/api/blogs/${encodeURIComponent(slugOrId)}?_=${Date.now()}`,
        15000,
      );
      if (blog && blog.title) return { blog, imageSource: "fallback" };
    } catch {
      // try full list as last resort
    }

    const list = await fetchJson("/data/blogs-list.json", 5000).catch(() => []);
    const fromList = Array.isArray(list)
      ? list.find((entry) => entry.slug === slugOrId || String(entry.id) === String(slugOrId))
      : null;
    if (fromList) return { blog: fromList, imageSource: "server" };

    throw new Error(`Blog not found with slug/ID: ${slugOrId}`);
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const slugOrId = params.get("slug") || params.get("id");
    if (!slugOrId) throw new Error("No blog slug or ID provided in URL");

    const { blog, imageSource } = await loadBlog(slugOrId);

    const imageUrl = resolveBlogImageUrl(blog.image, imageSource);

    document.getElementById("blog-title").textContent = blog.title;
    document.getElementById("blog-subtitle").textContent = blog.subtitle || "";
    document.getElementById("blog-author").textContent = blog.author || "Anonymous";
    document.getElementById("blog-date").textContent = blog.date || new Date().toLocaleDateString();
    document.getElementById("blog-content").innerHTML = blog.content || "<p>No content available.</p>";

    const authorImg = document.getElementById("blog-author-img");
    if (authorImg) {
      authorImg.src = imageUrl;
      authorImg.alt = blog.author || "Author";
      authorImg.onerror = () => {
        authorImg.onerror = null;
        authorImg.src = resolveBlogImageUrl("default-author.jpg", imageSource);
      };
    }

    document.title = `${blog.title} | Blogs`;
  } catch (err) {
    const errorBox = document.createElement("div");
    errorBox.style.cssText =
      "background: #ffebee; color: #c62828; padding: 20px; margin: 20px; border-radius: 8px;";
    errorBox.innerHTML = `
            <h3>⚠️ Blog Loading Error</h3>
            <p>${err.message}</p>
            <button onclick="window.history.back()" style="background: #c62828; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer;">Go Back</button>
        `;
    document.querySelector(".container")?.prepend(errorBox) || document.body.prepend(errorBox);
  }
});
