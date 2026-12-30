require("./lib/load-env");

const express = require("express");
const path = require("path");
const ejs = require("ejs");
const compression = require("compression");
const { redirects, primaryNav, footerColumns } = require("./lib/navigation");
const { siteConfig, organizationJsonLd, createMetadata } = require("./lib/seo/metadata");
const { createHttpsRedirect } = require("./lib/security/https-redirect");

const pagesRouter = require("./routes/pages");
const apiRouter = require("./routes/api");
const adminRouter = require("./lib/publishers/router");

const app = express();

// Prevent search indexing on staging only.
if (process.env.ATOMO_STAGING_NOINDEX === "1") {
  app.use((req, res, next) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    next();
  });
}

const HOST = process.env.HOST || (process.env.NODE_ENV === "production" ? "127.0.0.1" : "0.0.0.0");
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";
// Avoid long-lived immutable caching for non-fingerprinted assets (e.g. /js/header.js).
const staticCache = isProd ? { maxAge: "1h", etag: true } : {};
const assetVersion = process.env.ASSET_VERSION || "9";

if (isProd) {
  // Apache runs on this same EC2 instance; trust loopback only.
  // Never trust arbitrary private-network clients to assert HTTPS.
  app.set("trust proxy", (ip) => {
    const address = String(ip).replace(/^::ffff:/i, "");
    return address === "127.0.0.1" || address === "::1";
  });

  app.use(createHttpsRedirect({ canonicalOrigin: siteConfig.url }));
}

app.set("view engine", "ejs");
app.set("views", [path.join(__dirname, "views"), path.join(__dirname, "case_studies_page")]);
app.engine("html", ejs.__express);
app.locals.primaryNav = primaryNav;
app.locals.footerColumns = footerColumns;
app.locals.assetVersion = assetVersion;
app.locals.getCta = require("./lib/cta").getCta;

app.use(compression());

// Razorpay webhooks must retain their exact bytes for HMAC verification.
// Parse them separately with a strict limit before the general JSON parser.
app.use(
  "/api/razorpay/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  (req, res, next) => {
    req.rawBody = req.body;
    next();
  },
);
app.use(express.json({ limit: "80mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Unified first-party admin and local publisher assets.
app.use("/admin", adminRouter);
app.use("/uploads/blogs", express.static(path.join(__dirname, "public", "uploads", "blogs"), staticCache));
app.use("/uploads/news", express.static(path.join(__dirname, "public", "uploads", "news"), staticCache));
app.use("/uploads/orbit", express.static(require("./lib/publishers/orbit-store").orbitUploadDirectory, staticCache));
app.use("/assets/team", express.static(path.join(__dirname, "assets", "team"), staticCache));

app.get("/health", (req, res) => {
  res.status(200).type("text/plain").send("ok");
});

// Legacy URL redirects
for (const rule of redirects) {
  app.get(rule.source, (req, res) => {
    res.redirect(rule.permanent ? 301 : 302, rule.destination);
  });
}

app.use(express.static(path.join(__dirname, "public"), { index: false, ...staticCache }));
app.use("/data", express.static(path.join(__dirname, "public", "data"), staticCache));
app.use("/content", express.static(path.join(__dirname, "content"), staticCache));
app.use(
  "/assets/index_page_files",
  express.static(path.join(__dirname, "assets", "index_page_files"), staticCache),
);
app.use("/electron_page", express.static(path.join(__dirname, "electron_page"), staticCache));
app.use("/proton_page", express.static(path.join(__dirname, "proton_page"), staticCache));
app.use("/neutron_page", express.static(path.join(__dirname, "neutron_page"), staticCache));
app.use("/smarthome_asset", express.static(path.join(__dirname, "smarthome_asset"), staticCache));
app.use("/ai2", express.static(path.join(__dirname, "ai2"), staticCache));
app.use("/ai3", express.static(path.join(__dirname, "ai3"), staticCache));
app.use("/ai4", express.static(path.join(__dirname, "ai4"), staticCache));
app.use("/compressed", express.static(path.join(__dirname, "compressed"), staticCache));
app.use("/images", express.static(path.join(__dirname, "images"), staticCache));
app.use("/section2icon", express.static(path.join(__dirname, "section2icon"), staticCache));
app.use("/carrier_page", express.static(path.join(__dirname, "carrier_page"), staticCache));
app.use("/about_page", express.static(path.join(__dirname, "about_page"), staticCache));
app.use("/atomicos_page", express.static(path.join(__dirname, "atomicos_page"), staticCache));
app.use("/atomic_center_page", express.static(path.join(__dirname, "atomic_center_page"), staticCache));
app.use("/asnn_sdk_page", express.static(path.join(__dirname, "asnn_sdk_page"), staticCache));
app.use("/airowl_page", express.static(path.join(__dirname, "airowl_page"), staticCache));
app.use("/presskit_page", express.static(path.join(__dirname, "presskit_page"), staticCache));
app.use("/blogs", express.static(path.join(__dirname, "blogs"), staticCache));
app.use("/news", express.static(path.join(__dirname, "news"), staticCache));
app.use("/case_studies_page", express.static(path.join(__dirname, "case_studies_page"), staticCache));

app.use("/api", apiRouter);
app.use(pagesRouter);

app.use((req, res) => {
  const meta = createMetadata({
    title: "Page Not Found | Atomo",
    description: "The page you requested could not be found.",
    path: req.path,
    noindex: true,
  });
  res.status(404).render("404", { meta, path: req.path }, (err, body) => {
    if (err) return res.status(404).send("Not Found");
    res.status(404).render("layout", {
      body,
      meta,
      path: req.path,
      site: siteConfig,
      year: new Date().getFullYear(),
      orgJsonLd: organizationJsonLd(),
    });
  });
});

function startServer(options = {}) {
  const host = options.host ?? HOST;
  const port = options.port ?? PORT;
  const server = app.listen(port, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : port;
    if (require.main === module) {
      console.log(`Atomo website running at http://${host}:${actualPort}`);
    }
  });

  // Avoid 502s behind AWS ALB idle timeout (default 60s).
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use. Stop the other process or run:`);
      console.error(`  PORT=${Number(port) + 1} npm run dev:server`);
      console.error(`  kill $(lsof -t -i:${port})`);
      process.exit(1);
    }
    throw err;
  });

  return server;
}

function setupShutdown(server) {
  function shutdown(signal) {
    console.log(`${signal} received, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  }

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (require.main === module) {
  setupShutdown(startServer());
}

module.exports = app;
module.exports.startServer = startServer;
