#!/usr/bin/env node
/**
 * Renders Express pages to live/ for VS Code Go Live (no dev server needed).
 * Does not change app logic — only snapshots HTML output.
 */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { getAllRoutes } = require("../lib/seo/routes");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "live");

/** Mirror Express static folders inside live/ so Go Live serves CSS/JS/assets. */
const STATIC_LINKS = [
  ["assets", "public/assets"],
  ["css", "public/css"],
  ["js", "public/js"],
  ["developersImage", "public/developersImage"],
  ["section3", "public/section3"],
  ["section3icons", "public/section3icons"],
  ["content", "content"],
  ["electron_page", "electron_page"],
  ["proton_page", "proton_page"],
  ["neutron_page", "neutron_page"],
  ["smarthome_asset", "smarthome_asset"],
  ["ai2", "ai2"],
  ["ai3", "ai3"],
  ["ai4", "ai4"],
  ["compressed", "compressed"],
  ["images", "images"],
  ["section2icon", "section2icon"],
  ["carrier_page", "carrier_page"],
  ["about_page", "about_page"],
  ["atomicos_page", "atomicos_page"],
  ["atomic_center_page", "atomic_center_page"],
  ["asnn_sdk_page", "asnn_sdk_page"],
  ["presskit_page", "presskit_page"],
  ["blogs", "blogs"],
  ["data", "public/data"],
  ["news", "news"],
  ["case_studies_page", "case_studies_page"],
];

function linkStaticAssets() {
  for (const [name, sourceRel] of STATIC_LINKS) {
    const source = path.join(ROOT, sourceRel);
    const linkPath = path.join(OUT_DIR, name);
    if (!fs.existsSync(source)) continue;
    const relativeTarget = path.relative(path.dirname(linkPath), source);
    const type = fs.statSync(source).isDirectory() ? "dir" : "file";
    fs.symlinkSync(relativeTarget, linkPath, type);
  }

  // Root icons for WhatsApp link previews and browser tabs (Apache serves live/ directly).
  for (const file of [
    "favicon.ico",
    "favicon-192.png",
    "apple-touch-icon.png",
    "manifest.webmanifest",
  ]) {
    const source = path.join(ROOT, "public", file);
    const dest = path.join(OUT_DIR, file);
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, dest);
    }
  }

  // Express also serves project assets/index_page_files at /assets/index_page_files
  const indexPageFiles = path.join(ROOT, "assets", "index_page_files");
  const nestedLink = path.join(OUT_DIR, "assets", "index_page_files");
  if (fs.existsSync(indexPageFiles) && fs.existsSync(path.join(OUT_DIR, "assets"))) {
    fs.mkdirSync(path.dirname(nestedLink), { recursive: true });
    if (!fs.existsSync(nestedLink)) {
      fs.symlinkSync(
        path.relative(path.dirname(nestedLink), indexPageFiles),
        nestedLink,
        "dir",
      );
    }
  }
}

function writeContactConfig() {
  const { googleContactScriptUrl } = require("../config/contact");
  const outPath = path.join(ROOT, "public", "js", "contact-config.js");
  const content = `window.ATOMO_CONTACT_SCRIPT_URL=${JSON.stringify(googleContactScriptUrl || "")};\n`;
  fs.writeFileSync(outPath, content, "utf8");
}

function routeToOutPath(route) {
  if (route === "/") return path.join(OUT_DIR, "index.html");
  return path.join(OUT_DIR, route.slice(1), "index.html");
}

function fetchHtml(port, route) {
  return new Promise((resolve, reject) => {
    function request(pathname, redirectsLeft) {
      if (redirectsLeft <= 0) {
        reject(new Error(`${route}: too many redirects`));
        return;
      }

      http
        .get(
          {
            hostname: "127.0.0.1",
            port,
            path: pathname,
            headers: { Accept: "text/html" },
          },
          (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              const location = res.headers.location;
              const nextPath = location.startsWith("http")
                ? new URL(location).pathname
                : location.split("?")[0];
              res.resume();
              request(nextPath, redirectsLeft - 1);
              return;
            }

            if (res.statusCode !== 200) {
              res.resume();
              reject(new Error(`${route} -> HTTP ${res.statusCode}`));
              return;
            }

            const chunks = [];
            res.on("data", (chunk) => chunks.push(chunk));
            res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
          },
        )
        .on("error", reject);
    }

    request(route, 8);
  });
}

async function main() {
  process.env.HOST = "127.0.0.1";
  process.env.NODE_ENV = process.env.NODE_ENV || "development";

  const { startServer } = require("../server");
  const server = startServer({ host: "127.0.0.1", port: 0 });

  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const port = server.address().port;
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const routes = getAllRoutes();
  let ok = 0;
  let failed = 0;

  console.log(`Exporting ${routes.length} pages to live/ ...`);

  for (const route of routes) {
    try {
      const html = await fetchHtml(port, route);
      const outPath = routeToOutPath(route);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, html, "utf8");
      if (route === "/") {
        fs.writeFileSync(path.join(OUT_DIR, "home.html"), html, "utf8");
      }
      ok += 1;
      console.log(`  ✓ ${route}`);
    } catch (err) {
      failed += 1;
      console.warn(`  ✗ ${route}: ${err.message}`);
    }
  }

  await new Promise((resolve) => server.close(resolve));

  linkStaticAssets();
  writeContactConfig();

  try {
    const { syncBlogs } = require("./sync-blogs");
    await syncBlogs();
  } catch (err) {
    console.warn(`  ⚠ Blog sync skipped: ${err.message}`);
    if (!fs.existsSync(path.join(ROOT, "public", "data", "blogs-list.json"))) {
      console.warn("  ⚠ No blogs-list.json — blog pages will be slow until sync succeeds.");
    }
  }

  try {
    const { syncNews } = require("./sync-news");
    await syncNews();
  } catch (err) {
    console.warn(`  ⚠ News sync skipped: ${err.message}`);
    if (!fs.existsSync(path.join(ROOT, "news", "pub_news.json"))) {
      console.warn("  ⚠ No pub_news.json — newsroom will be empty until sync succeeds.");
    }
  }

  console.log("Linked static assets (css, js, images, videos) into live/");

  console.log(`\nDone: ${ok} exported, ${failed} failed → ${OUT_DIR}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
