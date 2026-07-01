const express = require("express");
const path = require("path");
const ejs = require("ejs");
const compression = require("compression");
const { redirects, primaryNav, footerColumns } = require("./lib/navigation");
const { siteConfig, organizationJsonLd, createMetadata } = require("./lib/seo/metadata");

const pagesRouter = require("./routes/pages");
const apiRouter = require("./routes/api");

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === "production";
const staticCache = isProd ? { maxAge: "1y", immutable: true } : {};

app.set("view engine", "ejs");
app.set("views", [path.join(__dirname, "views"), path.join(__dirname, "case_studies_page")]);
app.engine("html", ejs.__express);
app.locals.primaryNav = primaryNav;
app.locals.footerColumns = footerColumns;
app.locals.getCta = require("./lib/cta").getCta;

app.use(compression());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Legacy URL redirects
for (const rule of redirects) {
  app.get(rule.source, (req, res) => {
    res.redirect(rule.permanent ? 301 : 302, rule.destination);
  });
}

app.use(express.static(path.join(__dirname, "public"), { index: false, ...staticCache }));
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
app.use("/images", express.static(path.join(__dirname, "images"), staticCache));
app.use("/section2icon", express.static(path.join(__dirname, "section2icon"), staticCache));
app.use("/carrier_page", express.static(path.join(__dirname, "carrier_page"), staticCache));
app.use("/about_page", express.static(path.join(__dirname, "about_page"), staticCache));
app.use("/atomicos_page", express.static(path.join(__dirname, "atomicos_page"), staticCache));
app.use("/presskit_page", express.static(path.join(__dirname, "presskit_page"), staticCache));
app.use("/blogs", express.static(path.join(__dirname, "blogs"), staticCache));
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

const server = app.listen(PORT, () => {
  console.log(`Atomo website running at http://localhost:${PORT}`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Stop the other process or run:`);
    console.error(`  PORT=${Number(PORT) + 1} npm run dev`);
    console.error(`  kill $(lsof -t -i:${PORT})`);
    process.exit(1);
  }
  throw err;
});

module.exports = app;
