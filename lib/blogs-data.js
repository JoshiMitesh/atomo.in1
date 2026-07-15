const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "public", "data");
const LIST_PATH = path.join(DATA_DIR, "blogs-list.json");
const BLOGS_DIR = path.join(DATA_DIR, "blogs");

function slugToFilename(slug) {
  return String(slug || "untitled")
    .replace(/["""]/g, "")
    .replace(/['']/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 180) || "untitled";
}

function loadBlogsList() {
  try {
    const raw = fs.readFileSync(LIST_PATH, "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function loadBlogBySlugOrId(slugOrId) {
  if (!slugOrId) return null;

  const candidates = [
    path.join(BLOGS_DIR, `${slugToFilename(slugOrId)}.json`),
    path.join(BLOGS_DIR, `${slugOrId}.json`),
  ];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
      // try next candidate
    }
  }

  return loadBlogsList().find(
    (entry) => entry.slug === slugOrId || String(entry.id) === String(slugOrId),
  );
}

module.exports = {
  slugToFilename,
  loadBlogsList,
  loadBlogBySlugOrId,
};
