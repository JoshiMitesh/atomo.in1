#!/usr/bin/env node
/**
 * Snapshot news from the CMS API into static JSON for fast live-site loading.
 * Run during deploy (export-live) or manually: node scripts/sync-news.js
 */
const fs = require("fs");
const https = require("https");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const NEWS_PATH = path.join(ROOT, "news", "pub_news.json");
const NEWS_API = process.env.NEWS_API_URL || "https://atomo.in:3007/api/news";
const TIMEOUT_MS = Number(process.env.NEWS_SYNC_TIMEOUT_MS) || 60000;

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

async function syncNews() {
  const started = Date.now();
  console.log(`Syncing news from ${NEWS_API} ...`);

  const news = await fetchJson(NEWS_API);
  if (!Array.isArray(news)) {
    throw new Error("News API did not return an array");
  }

  fs.mkdirSync(path.dirname(NEWS_PATH), { recursive: true });
  fs.writeFileSync(NEWS_PATH, `${JSON.stringify(news, null, 2)}\n`, "utf8");

  const sizeKb = (fs.statSync(NEWS_PATH).size / 1024).toFixed(1);
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Synced ${news.length} articles → ${NEWS_PATH} (${sizeKb} KB) in ${elapsed}s`);
  return { count: news.length, newsPath: NEWS_PATH };
}

if (require.main === module) {
  syncNews().catch((err) => {
    console.error("[sync-news]", err.message);
    process.exit(1);
  });
}

module.exports = { syncNews };
