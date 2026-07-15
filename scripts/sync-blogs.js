#!/usr/bin/env node
/**
 * Snapshot blogs from the CMS API into static JSON for fast live-site loading.
 * Run during deploy (export-live) or manually: node scripts/sync-blogs.js
 */
const fs = require("fs");
const https = require("https");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const BLOGS_DIR = path.join(DATA_DIR, "blogs");
const LIST_PATH = path.join(DATA_DIR, "blogs-list.json");
const BLOGS_API = process.env.BLOGS_API_URL || "https://atomo.in:3001/api/blogs";
const TIMEOUT_MS = Number(process.env.BLOGS_SYNC_TIMEOUT_MS) || 120000;

function slugToFilename(slug) {
  return String(slug || "untitled")
    .replace(/["""]/g, "")
    .replace(/['']/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 180) || "untitled";
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: TIMEOUT_MS }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} from ${url}`));
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("timeout", () => {
      req.destroy();
      reject(new Error(`Timeout after ${TIMEOUT_MS}ms`));
    });
    req.on("error", reject);
  });
}

function toListEntry(blog) {
  const { content, ...rest } = blog;
  return rest;
}

async function syncBlogs() {
  const started = Date.now();
  console.log(`Syncing blogs from ${BLOGS_API} ...`);

  const blogs = await fetchJson(BLOGS_API);
  if (!Array.isArray(blogs)) {
    throw new Error("Blogs API did not return an array");
  }

  fs.mkdirSync(BLOGS_DIR, { recursive: true });

  const existing = fs.existsSync(BLOGS_DIR)
    ? fs.readdirSync(BLOGS_DIR).filter((name) => name.endsWith(".json"))
    : [];
  const written = new Set();

  for (const blog of blogs) {
    const slug = blog.slug || blog.id;
    if (!slug) continue;

    const filename = `${slugToFilename(slug)}.json`;
    written.add(filename);
    fs.writeFileSync(path.join(BLOGS_DIR, filename), JSON.stringify(blog), "utf8");

    if (blog.id && blog.id !== slug) {
      const idFile = `${slugToFilename(blog.id)}.json`;
      written.add(idFile);
      fs.writeFileSync(path.join(BLOGS_DIR, idFile), JSON.stringify(blog), "utf8");
    }
  }

  for (const name of existing) {
    if (!written.has(name)) {
      fs.unlinkSync(path.join(BLOGS_DIR, name));
    }
  }

  const list = blogs.map(toListEntry);
  fs.writeFileSync(LIST_PATH, JSON.stringify(list), "utf8");

  const listKb = (fs.statSync(LIST_PATH).size / 1024).toFixed(1);
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Synced ${blogs.length} blogs → ${LIST_PATH} (${listKb} KB) in ${elapsed}s`);
  return { count: blogs.length, listPath: LIST_PATH };
}

if (require.main === module) {
  syncBlogs().catch((err) => {
    console.error("[sync-blogs]", err.message);
    process.exit(1);
  });
}

module.exports = { syncBlogs, slugToFilename };
