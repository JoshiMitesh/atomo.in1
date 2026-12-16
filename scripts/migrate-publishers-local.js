#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const BLOG_SOURCE = process.env.BLOG_PUBLISHER_SOURCE || "/var/www/atomo-publishers/Blog/Blog_publisher";
const NEWS_SOURCE = process.env.NEWS_PUBLISHER_SOURCE || "/var/www/atomo-publishers/news_publisher";
const BLOG_DEST = path.join(ROOT, "public", "data");
const BLOG_UPLOAD_DEST = path.join(ROOT, "public", "uploads", "blogs");
const NEWS_DEST = path.join(ROOT, "news", "pub_news.json");
const NEWS_UPLOAD_DEST = path.join(ROOT, "public", "uploads", "news");

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function readArray(file) {
  if (!fs.existsSync(file)) return [];
  const value = readJson(file);
  if (!Array.isArray(value)) throw new Error("Expected an array in " + file);
  return value;
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}
function backup(file) {
  if (!fs.existsSync(file)) return null;
  const backupPath = file + ".pre-publisher-migration-" +
    new Date().toISOString().replace(/[:.]/g, "-") + ".bak";
  fs.copyFileSync(file, backupPath, fs.constants.COPYFILE_EXCL);
  return backupPath;
}
function copyTreeMissing(source, destination) {
  if (!fs.existsSync(source)) throw new Error("Missing publisher source: " + source);
  fs.mkdirSync(destination, { recursive: true });
  for (const name of fs.readdirSync(source)) {
    const from = path.join(source, name);
    const to = path.join(destination, name);
    const stat = fs.statSync(from);
    if (stat.isDirectory()) copyTreeMissing(from, to);
    else if (!fs.existsSync(to)) fs.copyFileSync(from, to);
  }
}
function safeSlug(value) {
  return String(value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150) || "article";
}
function localImage(value, folder) {
  if (typeof value !== "string" || !value.trim()) return null;
  const pathname = value.split("?")[0];
  const name = path.basename(pathname);
  if (!name || name === "." || name === "/") return null;
  return "/uploads/" + folder + "/" + name;
}
function mergeById(existing, incoming) {
  const merged = new Map(existing.map((item) => [String(item.id), item]));
  for (const item of incoming) {
    const key = String(item.id);
    merged.set(key, { ...(merged.get(key) || {}), ...item });
  }
  return [...merged.values()];
}

function main() {
  const sourceBlogs = readArray(path.join(BLOG_SOURCE, "data", "blogs.json"));
  const sourceNews = readArray(path.join(NEWS_SOURCE, "news.json"));
  const blogListFile = path.join(BLOG_DEST, "blogs-list.json");
  const newsFile = NEWS_DEST;
  const existingBlogs = readArray(blogListFile);
  const existingNews = readArray(newsFile);

  fs.mkdirSync(BLOG_DEST, { recursive: true });
  fs.mkdirSync(path.join(BLOG_DEST, "blogs"), { recursive: true });
  fs.mkdirSync(BLOG_UPLOAD_DEST, { recursive: true });
  fs.mkdirSync(path.dirname(NEWS_DEST), { recursive: true });
  fs.mkdirSync(NEWS_UPLOAD_DEST, { recursive: true });

  const blogBackup = backup(blogListFile);
  const newsBackup = backup(newsFile);

  copyTreeMissing(path.join(BLOG_SOURCE, "uploads"), BLOG_UPLOAD_DEST);
  copyTreeMissing(path.join(NEWS_SOURCE, "uploads"), NEWS_UPLOAD_DEST);

  const migratedBlogs = sourceBlogs.map((blog) => {
    const slug = String(blog.slug || blog.id || "article");
    const full = {
      ...blog,
      slug,
      image: localImage(blog.image, "blogs"),
    };
    const detailFile = path.join(BLOG_DEST, "blogs", safeSlug(slug) + ".json");
    writeJson(detailFile, full);
    const { content, ...summary } = full;
    return summary;
  });

  const mergedBlogs = mergeById(existingBlogs, migratedBlogs).map((blog) => {
    const source = migratedBlogs.find((item) => String(item.id) === String(blog.id));
    const chosen = source ? { ...blog, ...source } : blog;
    if (typeof chosen.image === "string" && /^https?:\/\//i.test(chosen.image)) {
      chosen.image = localImage(chosen.image, "blogs");
    }
    return chosen;
  });
  const migratedNews = sourceNews.map((item) => ({
    ...item,
    image: localImage(item.image, "news"),
  }));
  const mergedNews = mergeById(existingNews, migratedNews).map((item) => {
    if (typeof item.image === "string" && /^https?:\/\//i.test(item.image)) {
      item.image = localImage(item.image, "news");
    }
    return item;
  });

  writeJson(blogListFile, mergedBlogs);
  writeJson(newsFile, mergedNews);

  console.log("Imported " + sourceBlogs.length + " publisher blogs and " + sourceNews.length + " publisher news items.");
  console.log("Merged totals: " + mergedBlogs.length + " blogs; " + mergedNews.length + " news items.");
  console.log("Backups: " + (blogBackup || "no previous blog list") + "; " + (newsBackup || "no previous news file"));
  console.log("Existing upload files were preserved; only missing assets were copied.");
}
try {
  main();
} catch (error) {
  console.error("[publisher migration]", error.message);
  process.exit(1);
}
