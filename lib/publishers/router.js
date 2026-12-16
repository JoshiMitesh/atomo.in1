const express = require("express");
const cookieParser = require("cookie");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { COOKIE, configured, safeEqual, issue, cookieOptions, requireAdmin } = require("./auth");
const { readBlogs, publishBlog, deleteBlog, readNews, publishNews, deleteNews } = require("./store");
const { openDatabase } = require("../payments/booking-store");

const router = express.Router();
const ROOT = path.join(__dirname, "..", "..");
const view = (name) => path.join(ROOT, "views", "admin", name);

function parseCookies(header) {
  try { return cookieParser.parse(header || ""); } catch { return {}; }
}
router.use((req, _res, next) => { req.cookies = parseCookies(req.headers.cookie); next(); });

router.get("/login", (_req, res) => {
  if (!configured()) return res.status(503).send("Admin login is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD, and a 32+ character ADMIN_SESSION_SECRET in the server environment.");
  res.sendFile(view("login.html"));
});

router.post("/login", express.urlencoded({ extended: false }), (req, res) => {
  if (!configured()) return res.status(503).send("Admin login is not configured.");
  const limitKey = req.ip;
  const now = Date.now();
  const entry = attempts.get(limitKey);
  if (entry && entry.until > now && entry.count >= 10) return res.status(429).send("Too many sign-in attempts. Try again later.");
  const valid = safeEqual(req.body.username, process.env.ADMIN_USERNAME) && safeEqual(req.body.password, process.env.ADMIN_PASSWORD);
  if (!valid) {
    const current = entry && entry.until > now ? entry : { count: 0, until: now + 15 * 60 * 1000 };
    current.count++;
    attempts.set(limitKey, current);
    return res.status(401).sendFile(view("login.html"));
  }
  attempts.delete(limitKey);
  res.cookie(COOKIE, issue(process.env.ADMIN_USERNAME), cookieOptions(req));
  return res.redirect("/admin");
});
const attempts = new Map();

router.post("/logout", requireAdmin, (req, res) => {
  res.clearCookie(COOKIE, { path: "/admin", httpOnly: true, secure: req.secure || req.headers["x-forwarded-proto"] === "https", sameSite: "strict" });
  res.redirect("/admin/login");
});

router.get("/", requireAdmin, (_req, res) => res.sendFile(view("dashboard.html")));
router.get("/api/summary", requireAdmin, (_req, res) => {
  const db = openDatabase();
  try {
    const bookings = db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN payment_status = 'captured' THEN 1 ELSE 0 END) AS paid FROM prebookings").get();
    res.json({ bookings: bookings.total || 0, paidBookings: bookings.paid || 0, blogs: readBlogs().length, news: readNews().length });
  } finally { db.close(); }
});
router.get("/api/bookings", requireAdmin, (_req, res) => {
  const db = openDatabase();
  try {
    const rows = db.prepare(`SELECT booking_reference AS bookingReference, razorpay_order_id AS orderId, razorpay_payment_id AS paymentId, product_name AS productName, quantity, amount_minor AS amount, currency, customer_name AS customerName, customer_email AS customerEmail, customer_phone AS customerPhone, company, booking_status AS bookingStatus, payment_status AS paymentStatus, advance_credit_status AS advanceCreditStatus, invoice_reference AS invoiceReference, created_at AS createdAt, paid_at AS paidAt FROM prebookings ORDER BY id DESC LIMIT 500`).all();
    res.json(rows);
  } finally { db.close(); }
});
router.get("/api/blogs", requireAdmin, (_req, res) => res.json(readBlogs()));
router.post("/api/blogs", requireAdmin, (req, res) => {
  try { return res.status(201).json({ success: true, blog: publishBlog(req.body || {}) }); }
  catch (error) { return res.status(400).json({ error: error.message }); }
});
router.delete("/api/blogs/:id", requireAdmin, (req, res) => res.json({ success: deleteBlog(req.params.id) }));
router.get("/api/news", requireAdmin, (_req, res) => res.json(readNews()));
router.post("/api/news", requireAdmin, (req, res) => {
  try { return res.status(201).json({ success: true, news: publishNews(req.body || {}) }); }
  catch (error) { return res.status(400).json({ error: error.message }); }
});
router.delete("/api/news/:id", requireAdmin, (req, res) => res.json({ success: deleteNews(req.params.id) }));

module.exports = router;
