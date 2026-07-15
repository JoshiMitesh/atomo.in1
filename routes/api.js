const express = require("express");
const fs = require("fs");
const path = require("path");
const { rateLimit } = require("../lib/security/rate-limit");
const { loadBlogsList, loadBlogBySlugOrId } = require("../lib/blogs-data");

const router = express.Router();

function loadPubNews() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, "..", "news", "pub_news.json"), "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

router.get("/news", (req, res) => {
  res.json(loadPubNews());
});

router.get("/news/:id", (req, res) => {
  const item = loadPubNews().find((entry) => String(entry.id) === String(req.params.id));
  if (!item) {
    return res.status(404).json({ error: "News article not found." });
  }
  return res.json(item);
});

router.get("/blogs", (req, res) => {
  const blogs = loadBlogsList();
  if (!blogs.length) {
    return res.status(503).json({ error: "Blog data not available. Run: node scripts/sync-blogs.js" });
  }
  return res.json(blogs);
});

router.get("/blogs/:slugOrId", (req, res) => {
  const blog = loadBlogBySlugOrId(req.params.slugOrId);
  if (!blog) {
    return res.status(404).json({ error: "Blog not found." });
  }
  return res.json(blog);
});

const { contactApiSchema } = require("../lib/validation/contact");
const { appendContactToGoogleSheet } = require("../lib/integrations/google-sheets-contact");

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return req.headers["x-real-ip"] || req.ip || "unknown";
}

router.post("/contact", async (req, res) => {
  const ip = getClientIp(req);
  const limit = rateLimit({ key: `contact:${ip}`, limit: 5, windowMs: 15 * 60 * 1000 });

  if (!limit.success) {
    return res.status(429).json({
      error: "Too many requests. Please try again later.",
      retryAfter: Math.ceil((limit.resetAt - Date.now()) / 1000),
    });
  }

  const parsed = contactApiSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed.",
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const { website, ...submission } = parsed.data;
  if (website && website.length > 0) {
    return res.json({ ok: true });
  }

  try {
    await appendContactToGoogleSheet(submission, { ip });
    return res.json({ ok: true });
  } catch (error) {
    console.error("[contact] Failed to save submission:", error);
    return res.status(503).json({
      error: error.message || "Unable to send message. Please try again in a few minutes.",
      hint: "Update Google Apps Script from scripts/google-apps-script/contact-form.gs, then Deploy → New deployment.",
    });
  }
});

module.exports = router;
