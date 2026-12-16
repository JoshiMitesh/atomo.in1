#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const BLOG_SOURCE = process.env.BLOG_PUBLISHER_SOURCE || "/var/www/atomo-publishers/Blog/Blog_publisher";
const NEWS_SOURCE = process.env.NEWS_PUBLISHER_SOURCE || "/var/www/atomo-publishers/news_publisher";
const BLOG_DATA = path.join(ROOT, "public", "data");
const BLOG_LIST = path.join(BLOG_DATA, "blogs-list.json");
const BLOG_DETAIL_DIR = path.join(BLOG_DATA, "blogs");
const BLOG_UPLOAD_DEST = path.join(ROOT, "public", "uploads", "blogs");
const NEWS_FILE = path.join(ROOT, "news", "pub_news.json");
const NEWS_UPLOAD_DEST = path.join(ROOT, "public", "uploads", "news");

function readArray(file) {
  if (!fs.existsSync(file)) return [];
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(value)) throw new Error(path.relative(ROOT, file) + " must contain a JSON array.");
  return value;
}

function copyMissing(source, destination) {
  if (!fs.existsSync(source)) throw new Error("Missing publisher source: " + source);
  fs.mkdirSync(destination, { recursive: true });
  for (const name of fs.readdirSync(source)) {
    const from = path.join(source, name);
    const to = path.join(destination, name);
    const stat = fs.statSync(from);
    if (stat.isDirectory()) copyMissing(from, to);
    else if (!fs.existsSync(to)) fs.copyFileSync(from, to);
  }
}

function detailFilename(value) {
  return String(value || "untitled")
    .replace(/[""]/g, "")
    .replace(/['']/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 180) || "untitled";
}

function localImage(value, folder) {
  if (typeof value !== "string" || !value.trim()) return null;
  let pathname = value.trim();
  try {
    if (/^https?:\/\//i.test(pathname)) pathname = new URL(pathname).pathname;
  } catch {
    return null;
  }
  if (/^data:/i.test(pathname)) return value;
  const filename = path.basename(pathname.split("?")[0]);
  if (!filename || filename === "." || filename === "..") return null;
  return "/uploads/" + folder + "/" + filename;
}

function backupCurrentData() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupRoot = path.join(ROOT, ".local-data", "publisher-migration-backup-" + stamp);
  let created = false;
  for (const [source, relative] of [
    [BLOG_DATA, "public-data"],
    [NEWS_FILE, "pub_news.json"],
  ]) {
    if (!fs.existsSync(source)) continue;
    const destination = path.join(backupRoot, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: true });
    created = true;
  }
  return created ? backupRoot : null;
}

function loadExistingBlogDetail(item) {
  const candidates = [
    path.join(BLOG_DETAIL_DIR, detailFilename(item.slug) + ".json"),
    path.join(BLOG_DETAIL_DIR, String(item.id || "") + ".json"),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // Continue to the next compatible detail filename.
    }
  }
  return {};
}

function main() {
  const sourceBlogs = readArray(path.join(BLOG_SOURCE, "data", "blogs.json"));
  const sourceNews = readArray(path.join(NEWS_SOURCE, "news.json"));
  const existingBlogs = readArray(BLOG_LIST);
  const existingNews = readArray(NEWS_FILE);

  // Keep a complete local backup before changing any existing public content.
  const backup = backupCurrentData();

  copyMissing(path.join(BLOG_SOURCE, "uploads"), BLOG_UPLOAD_DEST);
  copyMissing(path.join(NEWS_SOURCE, "uploads"), NEWS_UPLOAD_DEST);
  fs.mkdirSync(BLOG_DETAIL_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(NEWS_FILE), { recursive: true });

  // Merge by stable ID: publisher records refresh matching items, while website-only
  // records remain present. Running this migration again does not create duplicates.
  const blogMap = new Map(existingBlogs.map((item) => [String(item.id), item]));
  for (const item of sourceBlogs) {
    const key = String(item.id || item.slug || "");
    if (!key) continue;
    blogMap.set(key, { ...(blogMap.get(key) || {}), ...item });
  }

  const mergedBlogs = [...blogMap.values()];
  for (const item of mergedBlogs) {
    const existingDetail = loadExistingBlogDetail(item);
    const full = {
      ...existingDetail,
      ...item,
      image: localImage(item.image || existingDetail.image, "blogs"),
    };
    const filename = detailFilename(full.slug || full.id) + ".json";
    fs.writeFileSync(path.join(BLOG_DETAIL_DIR, filename), JSON.stringify(full, null, 2) + "\n");
    if (full.id !== undefined && full.id !== null) {
      const idFile = path.join(BLOG_DETAIL_DIR, String(full.id) + ".json");
      if (!fs.existsSync(idFile)) fs.writeFileSync(idFile, JSON.stringify(full, null, 2) + "\n");
    }
    const { content, ...summary } = full;
    Object.assign(item, summary);
  }

  mergedBlogs.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  fs.writeFileSync(BLOG_LIST, JSON.stringify(mergedBlogs, null, 2) + "\n");

  const newsMap = new Map(existingNews.map((item) => [String(item.id), item]));
  for (const item of sourceNews) {
    const key = String(item.id || "");
    if (!key) continue;
    newsMap.set(key, { ...(newsMap.get(key) || {}), ...item });
  }
  const mergedNews = [...newsMap.values()].map((item) => ({
    ...item,
    image: localImage(item.image, "news"),
  }));
  mergedNews.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  fs.writeFileSync(NEWS_FILE, JSON.stringify(mergedNews, null, 2) + "\n");

  console.log("Merged " + sourceBlogs.length + " publisher blogs into " + mergedBlogs.length + " local blog records.");
  console.log("Merged " + sourceNews.length + " publisher news items into " + mergedNews.length + " local news records.");
  if (backup) console.log("Existing content backup: " + backup);
  console.log("All publisher uploads are copied locally; existing upload files are not overwritten.");
}

try {
  main();
} catch (error) {
  console.error("[publisher migration]", error.message);
  process.exit(1);
}
