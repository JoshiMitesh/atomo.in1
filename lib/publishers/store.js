const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..", "..");
const BLOG_LIST = path.join(ROOT, "public", "data", "blogs-list.json");
const BLOG_DIR = path.join(ROOT, "public", "data", "blogs");
const BLOG_UPLOADS = path.join(ROOT, "public", "uploads", "blogs");
const NEWS_FILE = path.join(ROOT, "news", "pub_news.json");
const NEWS_UPLOADS = path.join(ROOT, "public", "uploads", "news");

function readArray(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(value) ? value : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw new Error("Publisher data is invalid: " + path.basename(file));
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(temp, file);
}

function safeSlug(value) {
  return String(value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150) || "article";
}

function saveImage(dataUrl, folder, prefix) {
  if (!dataUrl) return null;
  if (typeof dataUrl !== "string" || dataUrl.length > 7 * 1024 * 1024) {
    throw new Error("Image is too large.");
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Only JPG, PNG, GIF, and WebP images are supported.");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");
  const ext = ({ "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp" })[match[1]];
  fs.mkdirSync(folder, { recursive: true });
  const name = prefix + "-" + Date.now() + "-" + crypto.randomBytes(5).toString("hex") + ext;
  fs.writeFileSync(path.join(folder, name), bytes, { flag: "wx", mode: 0o644 });
  return name;
}

function readBlogs() {
  return readArray(BLOG_LIST);
}

function publishBlog(input) {
  const title = String(input.title || "").trim();
  const content = String(input.content || "").trim();
  if (title.length < 3 || title.length > 200 || !content || content.length > 200000) {
    throw new Error("A title and content are required (title max 200 characters; content max 200,000).");
  }
  const list = readBlogs();
  const base = safeSlug(input.slug || title);
  let slug = base, suffix = 1;
  while (list.some((item) => item.slug === slug)) slug = base + "-" + suffix++;
  const imageName = saveImage(input.imageData, BLOG_UPLOADS, "blog");
  const blog = {
    id: String(Date.now()),
    title,
    category: String(input.category || "").slice(0, 100),
    subtitle: String(input.subtitle || "").slice(0, 300),
    content,
    author: String(input.author || "").slice(0, 120),
    position: String(input.position || "").slice(0, 120),
    date: String(input.date || new Date().toISOString().slice(0, 10)),
    image: imageName ? "/uploads/blogs/" + imageName : null,
    slug,
    featured: input.featured === true || input.featured === "true",
  };
  fs.mkdirSync(BLOG_DIR, { recursive: true });
  writeJson(path.join(BLOG_DIR, slug + ".json"), blog);
  writeJson(BLOG_LIST, [((({ content: _content, ...rest }) => rest)(blog)), ...list]);
  return blog;
}

function deleteBlog(id) {
  const list = readBlogs();
  const item = list.find((entry) => String(entry.id) === String(id));
  if (!item) return false;
  writeJson(BLOG_LIST, list.filter((entry) => String(entry.id) !== String(id)));
  const file = path.join(BLOG_DIR, safeSlug(item.slug || item.id) + ".json");
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return true;
}

function readNews() {
  return readArray(NEWS_FILE);
}

function uploadNewsImage(imageData) {
  const name = saveImage(imageData, NEWS_UPLOADS, "news");
  if (!name) throw new Error("Choose a news photo to upload.");
  return "/uploads/news/" + name;
}

function publishNews(input) {
  const title = String(input.title || "").trim();
  const content = String(input.content || "").trim();
  if (title.length < 3 || title.length > 200 || !content || content.length > 100000) {
    throw new Error("A title and content are required (title max 200 characters; content max 100,000).");
  }
  const news = readNews();
  const linkedinUrl = String(input.linkedinUrl || "").trim();
  let linkedinEmbedUrl = null;
  if (linkedinUrl) {
    let parsed;
    try { parsed = new URL(linkedinUrl); } catch { throw new Error("Enter a valid LinkedIn post URL."); }
    if (!["linkedin.com", "www.linkedin.com", "lnkd.in"].includes(parsed.hostname.toLowerCase())) {
      throw new Error("Only LinkedIn post URLs are supported.");
    }
    const postPath = decodeURIComponent(parsed.pathname);
    let match = postPath.match(/urn:li:(activity|share|ugcPost):(\d+)/i);
    if (!match) match = postPath.match(/(activity|share|ugcPost)-(\d+)/i);
    if (!match) throw new Error("Could not identify a LinkedIn post ID. Copy the individual post URL from LinkedIn.");
    const urn = match[0].startsWith("urn:") ? match[0] : "urn:li:" + match[1].toLowerCase() + ":" + match[2];
    linkedinEmbedUrl = "https://www.linkedin.com/embed/feed/update/" + urn;
  }
  let imageNames;
  if (input.imagePath) {
    const imagePath = String(input.imagePath);
    const imageName = path.basename(imagePath);
    if (imagePath !== "/uploads/news/" + imageName || !/^news-[A-Za-z0-9.-]+\\.(?:jpg|png|gif|webp)$/i.test(imageName) || !fs.existsSync(path.join(NEWS_UPLOADS, imageName))) {
      throw new Error("Uploaded news photo was not found. Upload the photo again.");
    }
    imageNames = [imageName];
  } else {
    const imageDataList = Array.isArray(input.imageDataList) ? input.imageDataList.slice(0, 12) : (input.imageData ? [input.imageData] : []);
    imageNames = imageDataList.map((data, index) => saveImage(data, NEWS_UPLOADS, "news-" + (index + 1))).filter(Boolean);
  }
  const imageName = imageNames[0] || null;
  const item = {
    id: news.reduce((max, entry) => Math.max(max, Number(entry.id) || 0), 0) + 1,
    title,
    subtitle: linkedinUrl ? "" : String(input.subtitle || "").slice(0, 300),
    date: String(input.date || new Date().toISOString().slice(0, 10)),
    content,
    image: imageName ? "/uploads/news/" + imageName : null,
    images: imageNames.map((name) => "/uploads/news/" + name),
    createdAt: new Date().toISOString(),
  };
  writeJson(NEWS_FILE, [item, ...news]);
  return item;
}

function deleteNews(id) {
  const news = readNews();
  const item = news.find((entry) => String(entry.id) === String(id));
  if (!item) return false;
  writeJson(NEWS_FILE, news.filter((entry) => String(entry.id) !== String(id)));
  const imagePaths = new Set([item.image, ...(Array.isArray(item.images) ? item.images : [])]);
  for (const imagePath of imagePaths) {
    if (typeof imagePath !== "string" || !imagePath.startsWith("/uploads/news/")) continue;
    const name = path.basename(imagePath);
    const file = path.join(NEWS_UPLOADS, name);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  return true;
}

module.exports = { readBlogs, publishBlog, deleteBlog, readNews, uploadNewsImage, publishNews, deleteNews };
