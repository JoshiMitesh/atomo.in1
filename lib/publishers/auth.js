const crypto = require("crypto");

const COOKIE = "atomo_admin";
const TTL_SECONDS = 8 * 60 * 60;

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function configured() {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD && process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32);
}

function sign(value) {
  return crypto.createHmac("sha256", process.env.ADMIN_SESSION_SECRET).update(value).digest("base64url");
}

function issue(username) {
  const payload = Buffer.from(JSON.stringify({ sub: username, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS })).toString("base64url");
  return payload + "." + sign(payload);
}

function verify(token) {
  if (!configured() || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2 || !safeEqual(sign(parts[0]), parts[1])) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return payload.sub === process.env.ADMIN_USERNAME && Number(payload.exp) > Math.floor(Date.now() / 1000);
  } catch { return false; }
}

function cookieOptions(req) {
  return { httpOnly: true, secure: req.secure || req.headers["x-forwarded-proto"] === "https", sameSite: "strict", path: "/admin", maxAge: TTL_SECONDS * 1000 };
}

function requireAdmin(req, res, next) {
  if (verify(req.cookies?.[COOKIE])) return next();
  if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Admin sign-in required." });
  return res.redirect("/admin/login");
}

module.exports = { COOKIE, configured, safeEqual, issue, verify, cookieOptions, requireAdmin };
