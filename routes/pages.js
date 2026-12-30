const express = require("express");
const {
  createMetadata,
  siteConfig,
  organizationJsonLd,
  websiteJsonLd,
  buildPageJsonLd,
  productJsonLd,
  serviceJsonLd,
  faqPageJsonLd,
  definedTermJsonLd,
  getSitemapEntry,
} = require("../lib/seo/metadata");
const { edgeComputingKeywords, edgeComputingFaqs } = require("../lib/seo/edge-computing-content");
const { getAllRoutes, getSitemapRoutes } = require("../lib/seo/routes");
const { getProduct, productList } = require("../content/products/index.js");
const { getSolution, solutions } = require("../content/solutions/index.js");
const {
  caseStudies,
  getCaseStudy,
  getFeaturedCaseStudies,
} = require("../content/case-studies/index.js");
const { getApprovedValue, getApprovedValues } = require("../lib/content/verification");
const { staticPages } = require("../lib/pages-data");
const { getGoogleContactScriptUrl } = require("../lib/integrations/google-sheets-contact");
const { developerHeroPages, developerHeroPathSet } = require("../content/developers/heroes");
const devPages = require("../content/developers/pages");
const { loadLegacyProductPage, isLegacyProductSlug } = require("../lib/legacy-product-pages");
const { getPrebookingPaymentDetails } = require("../lib/payments/prebooking");
const { getPublicRazorpayConfig } = require("../lib/payments/razorpay");

const { getRazorpayConfig } = require("../lib/payments/razorpay");
const { getBookingByReference, getOrCreateInvoiceReference } = require("../lib/payments/booking-store");
const { isValidBookingAccessToken } = require("../lib/payments/booking-access");
const { createAdvanceReceiptPdf } = require("../lib/payments/advance-receipt");
const { readTeamMembers, readPressKitItems, getPressKitDownload } = require("../lib/publishers/content-store");
const { readOrbitCompanies } = require("../lib/publishers/orbit-store");


const router = express.Router();

function renderPage(res, view, { path, meta, ...locals }) {
  res.render(view, { ...locals, path, meta, site: siteConfig }, (err, body) => {
    if (err) {
      console.error(err);
      return res.status(500).send("Internal Server Error");
    }
    res.render("layout", {
      body,
      meta,
      path,
      site: siteConfig,
      disableAnalytics: locals.disableAnalytics,
      year: new Date().getFullYear(),
      orgJsonLd: organizationJsonLd(),
      websiteJsonLd: locals.websiteJsonLd,
      jsonLd: locals.jsonLd,
      loadContactJs: locals.loadContactJs,
      loadContactAssets: locals.loadContactAssets,
      loadHomeAssets: locals.loadHomeAssets,
      loadCareersAssets: locals.loadCareersAssets,
      loadAtomicosAssets: locals.loadAtomicosAssets,
      loadAtomicCenterAssets: locals.loadAtomicCenterAssets,
      loadAsnnSdkAssets: locals.loadAsnnSdkAssets,
      loadPressKitAssets: locals.loadPressKitAssets,
      loadBlogsAssets: locals.loadBlogsAssets,
      loadBlogDetailAssets: locals.loadBlogDetailAssets,
      loadNewsroomAssets: locals.loadNewsroomAssets,
      loadNewsroomArticleAssets: locals.loadNewsroomArticleAssets,
      loadCaseStudiesAssets: locals.loadCaseStudiesAssets,
      loadCompareAssets: locals.loadCompareAssets,
      loadSolutionComingSoonAssets: locals.loadSolutionComingSoonAssets,
      loadSolutionsAssets: locals.loadSolutionsAssets,
      loadDeveloperHeroAssets: locals.loadDeveloperHeroAssets,
      developerHeroImage: locals.developerHeroImage,
      loadDevelopersAssets: locals.loadDevelopersAssets,
      loadLegalAssets: locals.loadLegalAssets,
      loadSitePageAssets: locals.loadSitePageAssets,
      productHeadExtras: locals.productHeadExtras,
      legacyProductLayout: locals.legacyProductLayout,
    });
  });
}

router.get("/", (req, res) => {
  const meta = createMetadata({
    title: "Atomo Innovation | Edge Computing Platform for AI & IoT",
    description:
      "Atomo Innovation is an edge computing company building integrated hardware, AtomicOS, and ASNN SDK for real-time AI at factories, cities, and critical infrastructure.",
    path: "/",
    ogType: "website",
  });
  renderPage(res, "home/home.html", {
    path: "/",
    meta,
    solutions,
    productList,
    loadHomeAssets: true,
    websiteJsonLd: websiteJsonLd(),
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/",
      }),
      faqPageJsonLd(siteConfig.homePageFaqs),
    ],
  });
});

router.get("/sitemap.xml", (req, res) => {
  const now = new Date().toISOString().split("T")[0];
  const urls = getSitemapRoutes()
    .map((p) => {
      const entry = getSitemapEntry(p);
      return `  <url>\n    <loc>${entry.loc}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`;
    })
    .join("\n");
  res.type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`,
  );
});

router.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(
    `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${siteConfig.url}/sitemap.xml\nHost: ${siteConfig.url}\n`,
  );
});

router.get("/llms.txt", (req, res) => {
  const routes = getSitemapRoutes();
  const body = `# ${siteConfig.name}

> ${siteConfig.tagline}

${siteConfig.description}

## Primary topic

- Edge computing platform: ${siteConfig.url}/edge-computing

## Contact

- Email: ${siteConfig.email}
- Website: ${siteConfig.url}

## Key pages

${routes.map((p) => `- ${siteConfig.url}${p === "/" ? "" : p}`).join("\n")}

## About

${siteConfig.legalName} builds integrated edge AI infrastructure, from purpose-built hardware to
AtomicOS, ASNN SDK and Atomic Center fleet management.
`;
  res.type("text/plain").send(body);
});

router.get("/rss.xml", (req, res) => {
  const pubDate = new Date().toUTCString();
  const items = getSitemapRoutes()
    .map(
      (p) => `    <item>
      <title>${p === "/" ? "Home" : p}</title>
      <link>${siteConfig.url}${p === "/" ? "" : p}</link>
      <guid isPermaLink="true">${siteConfig.url}${p === "/" ? "" : p}</guid>
      <description>Atomo Innovation, ${siteConfig.tagline}</description>
      <pubDate>${pubDate}</pubDate>
    </item>`,
    )
    .join("\n");
  res.type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n<title>${siteConfig.name}</title>\n<link>${siteConfig.url}</link>\n<description>${siteConfig.description}</description>\n<language>en-in</language>\n<lastBuildDate>${pubDate}</lastBuildDate>\n<atom:link href="${siteConfig.url}/rss.xml" rel="self" type="application/rss+xml" />\n${items}\n</channel>\n</rss>`,
  );
});

router.get("/favicon.ico", (req, res) => {
  res.sendFile(require("path").join(__dirname, "..", "public", "assets", "brand", "favicon.ico"));
});

router.get("/manifest.webmanifest", (req, res) => {
  res.json({
    name: siteConfig.name,
    short_name: "Atomo",
    description: siteConfig.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "en-IN",
    dir: "ltr",
    background_color: "#ffffff",
    theme_color: "#00e5ff",
    categories: ["business", "productivity", "technology"],
    icons: [
      { src: "/assets/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/assets/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ],
  });
});

router.get("/products/compare", (req, res) => {
  const specLabels = [];
  for (const product of productList) {
    for (const spec of product.specs) {
      if (getApprovedValue(spec.value)) specLabels.push(spec.label);
    }
  }
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Products", href: "/products" },
    { label: "Compare" },
  ];
  const meta = createMetadata({
    title: "Compare Atomo Processing Units | Electron, Proton & Neutron",
    description:
      "Compare Electron, Proton and Neutron specifications side by side. Only verified specifications are shown.",
    path: "/products/compare",
  });
  renderPage(res, "pages/compare", {
    path: "/products/compare",
    meta,
    loadCompareAssets: true,
    specLabels: [...new Set(specLabels)],
    productList,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/products/compare",
      breadcrumbs,
    }),
  });
});

router.get("/products/:slug/prebook", (req, res) => {
  const product = getProduct(req.params.slug);
  if (!product || product.slug !== "electron") return res.status(404).render("404", {
    meta: createMetadata({ title: "Page Not Found | Atomo", description: "The page you requested could not be found.", path: req.path, noindex: true }),
    path: req.path,
  });
  const meta = createMetadata({
    title: "Pre-book " + product.name + " | Atomo",
    description: "Reserve " + product.name + " with a USD 99 advance payment credited toward the final invoice.",
    path: req.path,
    image: product.ogImage || product.heroImage,
  });
  renderPage(res, "products/prebook", {
    path: req.path,
    meta,
    product,
    prebookStage: "cart",
    prebookingPayment: getPrebookingPaymentDetails(),
    razorpayConfig: getPublicRazorpayConfig(),
  });
});


function findAuthorizedPrebooking(req, product) {
  const reference = String(req.query.reference || "");
  const token = String(req.query.token || "");

  if (!/^ATM-[A-F0-9]{12}$/.test(reference)) return null;

  let config;
  try {
    config = getRazorpayConfig();
  } catch {
    return null;
  }

  if (!isValidBookingAccessToken(reference, token, config.keySecret)) {
    return null;
  }

  const booking = getBookingByReference(reference);

  if (
    !booking ||
    booking.productSlug !== product.slug ||
    booking.paymentStatus !== "captured" ||
    booking.bookingStatus !== "payment_received_pending_confirmation" ||
    booking.currency !== "USD"
  ) {
    return null;
  }

  return booking;
}

router.get("/products/:slug/prebook/success", (req, res) => {
  const product = getProduct(req.params.slug);
  if (!product) return res.sendStatus(404);

  const booking = findAuthorizedPrebooking(req, product);
  if (!booking) return res.sendStatus(404);

  res.set({
    "Cache-Control": "no-store, private",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });

  const token = String(req.query.token);
  const reference = booking.bookingReference;
  const receiptUrl =
    `/products/${encodeURIComponent(product.slug)}/prebook/receipt` +
    `?reference=${encodeURIComponent(reference)}` +
    `&token=${encodeURIComponent(token)}`;

  const meta = createMetadata({
    title: "Pre-booking Payment Confirmed | " + product.name + " | Atomo",
    description: "Your advance payment has been verified.",
    path: req.path,
    noindex: true,
  });

  return renderPage(res, "products/prebook-success", {
    path: req.path,
    meta,
    product,
    booking,
    receiptUrl,
    disableAnalytics: true,
  });
});

router.get("/products/:slug/prebook/receipt", (req, res) => {
  const product = getProduct(req.params.slug);
  if (!product) return res.sendStatus(404);

  const booking = findAuthorizedPrebooking(req, product);
  if (!booking) return res.sendStatus(404);

  res.set({
    "Cache-Control": "no-store, private",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Type": "application/pdf",
    "Content-Disposition":
      `attachment; filename="Atomo-${booking.productSlug === "electron" ? "Advance-Invoice" : "Advance-Receipt"}-${booking.bookingReference}.pdf"`,
  });

  if (booking.productSlug === "electron") {
    const invoiceReference = getOrCreateInvoiceReference(booking.bookingReference);
    return createAdvanceReceiptPdf({ ...booking, invoiceReference }, res);
  }

  return createAdvanceReceiptPdf(booking, res);
});

router.get("/products/:slug/prebook/:stage", (req, res) => {
  const product = getProduct(req.params.slug);
  const stageMap = { "payment-failed": "failed" };
  const prebookStage = stageMap[req.params.stage];
  if (!product || product.slug !== "electron" || !prebookStage) return res.status(404).render("404", {
    meta: createMetadata({ title: "Page Not Found | Atomo", description: "The page you requested could not be found.", path: req.path, noindex: true }),
    path: req.path,
  });
  const meta = createMetadata({
    title: (prebookStage === "confirmed" ? "Pre-booking Preview" : "Checkout Unavailable") + " | " + product.name + " | Atomo",
    description: "Preview the " + product.name + " pre-booking UI.",
    path: req.path,
    image: product.ogImage || product.heroImage,
    noindex: true,
  });
  renderPage(res, "products/prebook", {
    path: req.path,
    meta,
    product,
    prebookStage,
    prebookingPayment: getPrebookingPaymentDetails(),
    razorpayConfig: getPublicRazorpayConfig(),
  });
});

router.get("/products/:slug", (req, res) => {
  const product = getProduct(req.params.slug);
  if (!product) {
    return res.status(404).render("404", {
      meta: createMetadata({
        title: "Page Not Found | Atomo",
        description: "The page you requested could not be found.",
        path: req.path,
        noindex: true,
      }),
      path: req.path,
    });
  }

  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Products", href: "/products" },
    { label: product.name },
  ];
  const meta = createMetadata({
    title: product.seoTitle,
    description: product.seoDescription,
    path: `/products/${product.slug}`,
    image: product.ogImage || product.heroImage,
    ogType: "product",
  });
  const jsonLd = buildPageJsonLd({
    title: meta.title,
    description: meta.description,
    url: meta.url,
    path: meta.path,
    breadcrumbs,
    extras: [productJsonLd(product)],
  });

  if (isLegacyProductSlug(req.params.slug)) {
    const legacy = loadLegacyProductPage(req.params.slug);
    return renderPage(res, "products/legacy", {
      path: `/products/${product.slug}`,
      meta,
      productHeadExtras: legacy.headExtras,
      bodyHtml: legacy.bodyHtml,
      legacyProductLayout: true,
      jsonLd,
    });
  }

  renderPage(res, "pages/product", {
    path: `/products/${product.slug}`,
    meta,
    product,
    breadcrumbs,
    jsonLd,
  });
});

router.get("/solutions/:slug", (req, res) => {
  const solution = getSolution(req.params.slug);
  if (!solution) {
    return res.status(404).render("404", {
      meta: createMetadata({
        title: "Page Not Found | Atomo",
        description: "The page you requested could not be found.",
        path: req.path,
        noindex: true,
      }),
      path: req.path,
    });
  }

  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Solutions", href: "/solutions" },
    { label: solution.name },
  ];
  const meta = createMetadata({
    title: solution.seoTitle,
    description: solution.seoDescription,
    path: `/solutions/${solution.slug}`,
    image: solution.image,
  });
  renderPage(res, "pages/solution", {
    path: `/solutions/${solution.slug}`,
    meta,
    solution,
    solutions,
    breadcrumbs,
    loadSolutionsAssets: true,
    loadSitePageAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: meta.path,
      breadcrumbs,
      extras: [serviceJsonLd(solution)],
    }),
  });
});

router.get("/contact", (req, res) => {
  const valid = ["general", "demo", "enterprise", "product", "specs", "partnership", "developer", "media", "career", "support"];
  const interest = valid.includes(req.query.interest) ? req.query.interest : "general";
  const breadcrumbs = [{ label: "Home", href: "/" }, { label: "Contact" }];
  const meta = createMetadata({
    title: "Contact Atomo | Edge AI Infrastructure",
    description:
      "Contact Atomo Innovation for deployment inquiries, developer programs, partnerships, media and careers.",
    path: "/contact",
  });
  renderPage(res, "pages/contact", {
    path: "/contact",
    meta,
    interest,
    breadcrumbs,
    googleContactScriptUrl: getGoogleContactScriptUrl(),
    loadContactJs: true,
    loadContactAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/contact",
      breadcrumbs,
    }),
  });
});

const jobPostingJsonLd = {
  "@context": "https://schema.org",
  "@type": "JobPosting",
  title: "Multiple Roles - IoT Development, AI Engineering, Smart Device Manufacturing",
  description:
    "Join Atomo Innovation Pvt. Ltd. and work on cutting-edge IoT, AI, and automation technologies. Explore roles in hardware, software, and research.",
  datePosted: "2025-08-27",
  employmentType: "FULL_TIME",
  hiringOrganization: {
    "@type": "Organization",
    name: "Atomo Innovation Pvt. Ltd.",
    sameAs: "https://atomo.in/",
    logo: "https://atomo.in/assets/atomoheaderlogo.png",
  },
  jobLocation: {
    "@type": "Place",
    address: {
      "@type": "PostalAddress",
      streetAddress: "W-406 4th Floor, Siddhraj Z Square Near Landmark Mall Kudasan",
      addressLocality: "Gandhinagar",
      addressRegion: "Gujarat",
      postalCode: "382421",
      addressCountry: "IN",
    },
  },
  applicantLocationRequirements: {
    "@type": "Country",
    name: "India",
  },
};

router.get("/company/careers", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Company", href: "/company" },
    { label: "Careers" },
  ];
  const meta = createMetadata({
    title: "Careers at Atomo | Join Our Innovation Team",
    description:
      "Join Atomo Innovation - Career opportunities in IoT development, AI engineering, and smart device manufacturing. Grow with our innovative team.",
    path: "/company/careers",
  });
  renderPage(res, "company/careers.html", {
    path: "/company/careers",
    meta,
    loadCareersAssets: true,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/company/careers",
        breadcrumbs,
      }),
      jobPostingJsonLd,
    ],
  });
});

router.get("/company/team", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Company", href: "/company" },
    { label: "Team" },
  ];
  const meta = createMetadata({
    title: "Team | The People Behind Every Breakthrough | Atomo",
    description:
      "Meet the people behind Atomo Innovation - a team of engineers and developers building integrated edge AI infrastructure for the physical world.",
    path: "/company/team",
  });
  renderPage(res, "company/team.html", {
    path: "/company/team",
    meta,
    teamMembers: readTeamMembers(),
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/company/team",
      breadcrumbs,
    }),
  });
});

router.get("/edge-computing", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Edge Computing" },
  ];
  const meta = createMetadata({
    title: "Edge Computing Platform, Hardware & AI Solutions | Atomo Innovation",
    description:
      "Atomo Innovation is an edge computing company delivering integrated hardware, AtomicOS, ASNN SDK, and fleet management for real-time AI at factories, cities, and critical infrastructure.",
    path: "/edge-computing",
    keywords: edgeComputingKeywords,
  });
  renderPage(res, "platform/edge-computing.html", {
    path: "/edge-computing",
    meta,
    faqs: edgeComputingFaqs,
    loadSitePageAssets: true,
    websiteJsonLd: websiteJsonLd(),
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/edge-computing",
        breadcrumbs,
      }),
      definedTermJsonLd({
        name: "Edge computing",
        description: edgeComputingFaqs[0].answer,
        url: meta.url,
      }),
      faqPageJsonLd(edgeComputingFaqs),
    ],
  });
});

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "AtomicOS",
  operatingSystem: "Linux-based IoT OS",
  applicationCategory: "Operating System",
  description:
    "AtomicOS is a high-performance Linux OS built for AI, IoT, and edge computing. Designed for speed, security, and intelligence, right from the silicon to the cloud.",
  image: "https://atomo.in/atomicos/assets/social-atomicos.jpg",
  softwareVersion: "1.0",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
    availability: "https://schema.org/PreOrder",
  },
  publisher: {
    "@type": "Organization",
    name: "Atomo Innovation",
    url: "https://atomo.in",
  },
  url: "https://atomo.in/platform/atomicos",
};

const atomicCenterJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Atomic Center",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "Atomic Center is Atomo Innovation' centralized platform for registering, organizing, and remotely managing edge gateways, industrial PCs, and IoT devices.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
    availability: "https://schema.org/PreOrder",
  },
  publisher: {
    "@type": "Organization",
    name: "Atomo Innovation",
    url: "https://atomo.in",
  },
  url: "https://atomo.in/platform/atomic-center",
};

router.get("/platform/atomic-center", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Platform", href: "/platform" },
    { label: "Atomic Center" },
  ];
  const meta = createMetadata({
    title: "Atomic Center: Unified Onboarding & Remote Management | Atomo Innovation",
    description:
      "Atomic Center is Atomo Innovation' centralized platform for registering, organizing, and remotely managing edge gateways, industrial PCs, and IoT devices.",
    path: "/platform/atomic-center",
  });
  renderPage(res, "platform/atomic-center.html", {
    path: "/platform/atomic-center",
    meta,
    loadAtomicCenterAssets: true,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/platform/atomic-center",
        breadcrumbs,
      }),
      atomicCenterJsonLd,
    ],
  });
});

router.get("/platform/atomicos", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Platform", href: "/platform" },
    { label: "AtomicOS" },
  ];
  const meta = createMetadata({
    title: "AtomicOS | IoT Operating System & Smart Device Platform",
    description:
      "AtomicOS - IoT operating system optimized for Atomo devices, delivering smooth performance and seamless connectivity.",
    path: "/platform/atomicos",
  });
  renderPage(res, "platform/atomicos.html", {
    path: "/platform/atomicos",
    meta,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/platform/atomicos",
        breadcrumbs,
      }),
      softwareApplicationJsonLd,
    ],
  });
});

const asnnSdkJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "ASNN SDK",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Linux, Embedded",
  description:
    "ASNN (Atomic Software Neutral Network) SDK is an inference runtime for deploying deep learning models on embedded edge hardware.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
    availability: "https://schema.org/PreOrder",
  },
  publisher: {
    "@type": "Organization",
    name: "Atomo Innovation",
    url: "https://atomo.in",
  },
  url: "https://atomo.in/platform/asnn-sdk",
};

router.get("/platform/asnn-sdk", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Platform", href: "/platform" },
    { label: "ASNN SDK" },
  ];
  const meta = createMetadata({
    title: "ASNN SDK: Edge AI Inference Runtime | Atomo Innovation",
    description:
      "ASNN (Atomic Software Neutral Network) SDK is an inference runtime for deploying deep learning models on embedded edge hardware.",
    path: "/platform/asnn-sdk",
  });
  renderPage(res, "platform/asnn-sdk.html", {
    path: "/platform/asnn-sdk",
    meta,
    loadAsnnSdkAssets: true,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/platform/asnn-sdk",
        breadcrumbs,
      }),
      asnnSdkJsonLd,
    ],
  });
});

router.get("/platform/atomo-orbit", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Platform", href: "/platform" },
    { label: "Atomo Orbit Program" },
  ];
  const meta = createMetadata({
    title: "Atomo Orbit Program | Build with Atomo Innovation",
    description:
      "Atomo Orbit is an ecosystem program for startups, developers, researchers, system integrators and technology partners building Edge AI, computer vision and IoT solutions.",
    path: "/platform/atomo-orbit",
    keywords: [
      "Atomo Orbit",
      "Edge AI startup program",
      "computer vision ecosystem",
      "industrial IoT",
      "Atomo Innovation",
    ],
  });
  renderPage(res, "platform/atomo-orbit.html", {
    path: "/platform/atomo-orbit",
    meta,
    orbitCompanies: readOrbitCompanies(),
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/platform/atomo-orbit",
      breadcrumbs,
    }),
  });
});

router.get("/platform/airowl", (req, res) => {
  res.redirect(301, "/platform");
});

const pressKitWebPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: "Atomo Press Kit | Media Resources & Company Information",
  url: "https://atomo.in/press-kit",
  description:
    "Media resources, company information, and press releases for journalists and content creators.",
  publisher: {
    "@type": "Organization",
    name: "Atomo Innovation Pvt. Ltd.",
    logo: {
      "@type": "ImageObject",
      url: "https://atomo.in/assets/atomoheaderlogo.png",
    },
  },
  mainEntity: [
    { "@type": "MediaObject", name: "About Atomo", url: "https://atomo.in/presskit_page/press_icons/icon.svg" },
    { "@type": "MediaObject", name: "Atomo Logo", url: "https://atomo.in/presskit_page/press_icons/icon2.svg" },
    { "@type": "MediaObject", name: "Founder's Profile", url: "https://atomo.in/presskit_page/press_icons/icon3.svg" },
    { "@type": "MediaObject", name: "Founder's Pictures", url: "https://atomo.in/presskit_page/press_icons/icon4.svg" },
    { "@type": "MediaObject", name: "Atomo Brand Guidelines", url: "https://atomo.in/presskit_page/press_icons/icon6.svg" },
    { "@type": "MediaObject", name: "Product Photos", url: "https://atomo.in/presskit_page/press_icons/icon7.svg" },
  ],
};

router.get("/resources/case-studies", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Resources", href: "/resources" },
    { label: "Case Studies" },
  ];
  const meta = createMetadata({
    title: "Case Studies | Atomo Innovation",
    description:
      "Atomo Innovation delivers next-generation AI-powered IoT edge solutions with Electron and AtomicOS, with real-time decision-making, security, and distributed intelligence for industrial environments.",
    path: "/resources/case-studies",
  });
  renderPage(res, "case-studies.html", {
    path: "/resources/case-studies",
    meta,
    loadCaseStudiesAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/resources/case-studies",
      breadcrumbs,
    }),
  });
});

router.get("/resources/case-studies/:slug", (req, res) => {
  const { slug } = req.params;
  const caseStudy = getCaseStudy(slug);
  if (!caseStudy) {
    return res.status(404).render("404", {
      meta: createMetadata({
        title: "Page Not Found | Atomo",
        description: "The page you requested could not be found.",
        path: req.path,
        noindex: true,
      }),
      path: req.path,
    });
  }
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Resources", href: "/resources" },
    { label: "Case Studies", href: "/resources/case-studies" },
    { label: caseStudy.title },
  ];
  const pagePath = `/resources/case-studies/${slug}`;
  const meta = createMetadata({
    title: `${caseStudy.title} | Case Study | Atomo`,
    description: caseStudy.overview,
    path: pagePath,
    image: caseStudy.heroImage,
  });
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: caseStudy.title,
    description: caseStudy.overview,
    author: { "@type": "Organization", name: siteConfig.legalName },
    publisher: {
      "@type": "Organization",
      name: siteConfig.legalName,
      logo: { "@type": "ImageObject", url: `${siteConfig.url}/assets/brand/atomo-logo.png` },
    },
    mainEntityOfPage: meta.url,
  };
  renderPage(res, "resources/case-study-detail", {
    path: pagePath,
    meta,
    caseStudy,
    loadCaseStudiesAssets: true,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: pagePath,
        breadcrumbs,
      }),
      articleJsonLd,
    ],
  });
});

const blogJsonLd = {
  "@context": "https://schema.org",
  "@type": "Blog",
  name: "Atomo Innovation Blogs",
  url: "https://atomo.in/resources/blogs",
  description:
      "Technical articles on edge AI, computer vision, industrial deployments, and Atomo platform updates.",
  publisher: {
    "@type": "Organization",
    name: "Atomo Innovation PVT. LTD.",
    url: "https://atomo.in",
    logo: "https://atomo.in/assets/atomoheaderlogo.png",
    sameAs: [
      "https://www.facebook.com/profile.php?id=61574809191751",
      "https://x.com/AtomoHQ",
      "https://www.instagram.com/atomo.in/",
      "https://www.linkedin.com/company/atomo-in",
    ],
  },
};

router.get("/resources/blogs", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Resources", href: "/resources" },
    { label: "Blogs" },
  ];
  const meta = createMetadata({
    title: "Blogs | Atomo Innovation",
    description:
      "Technical articles on edge AI, computer vision, industrial deployments, and Atomo platform updates.",
    path: "/resources/blogs",
  });
  renderPage(res, "resources/blogs.html", {
    path: "/resources/blogs",
    meta,
    loadBlogsAssets: true,
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/resources/blogs",
        breadcrumbs,
      }),
      blogJsonLd,
    ],
  });
});

router.get("/resources/blogs/detail", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Resources", href: "/resources" },
    { label: "Blogs", href: "/resources/blogs" },
    { label: "Article" },
  ];
  const meta = createMetadata({
    title: "Blog Detail | Atomo Innovation",
    description: "Detailed blog post from Atomo Innovation covering smart living and IoT topics.",
    path: "/resources/blogs/detail",
  });
  renderPage(res, "resources/blog-detail.html", {
    path: "/resources/blogs/detail",
    meta,
    loadBlogDetailAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/resources/blogs/detail",
      breadcrumbs,
    }),
  });
});

router.get("/newsroom", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Company", href: "/company" },
    { label: "Newsroom" },
  ];
  const meta = createMetadata({
    title: "Newsroom | Atomo Innovation",
    description:
      "Latest news, announcements and media coverage from Atomo Innovation.",
    path: "/newsroom",
  });
  renderPage(res, "resources/newsroom.html", {
    path: "/newsroom",
    meta,
    loadNewsroomAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/newsroom",
      breadcrumbs,
    }),
  });
});

router.get("/newsroom/article", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Company", href: "/company" },
    { label: "Newsroom", href: "/newsroom" },
    { label: "Article" },
  ];
  const meta = createMetadata({
    title: "News Article | Atomo Innovation",
    description: "Read the latest news and announcements from Atomo Innovation.",
    path: "/newsroom/article",
  });
  renderPage(res, "resources/newsroom-article.html", {
    path: "/newsroom/article",
    meta,
    loadNewsroomArticleAssets: true,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/newsroom/article",
      breadcrumbs,
    }),
  });
});

router.get("/press-kit/download/:id", (req, res) => { const file = getPressKitDownload(req.params.id); if (!file) return res.sendStatus(404); res.download(file.path, file.fileName); });

router.get("/press-kit", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Resources", href: "/resources" },
    { label: "Press Kit" },
  ];
  const meta = createMetadata({
    title: "Atomo Press Kit | Media Resources & Company Information",
    description:
      "Atomo Press Kit - Media resources, company information, product images, and press releases for journalists and content creators.",
    path: "/press-kit",
  });
  renderPage(res, "resources/press-kit.html", {
    path: "/press-kit",
    meta,
    loadPressKitAssets: true,
    pressKitItems: readPressKitItems(),
    jsonLd: [
      ...buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: "/press-kit",
        breadcrumbs,
      }),
      pressKitWebPageJsonLd,
    ],
  });
});

router.get("/company/about", (req, res) => {
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Company", href: "/company" },
    { label: "About" },
  ];
  const meta = createMetadata({
    title: "About Atomo Innovation | Edge Computing Company",
    description:
      "Atomo Innovation is an edge computing company headquartered in Gandhinagar, India, building integrated hardware, AtomicOS, and AI infrastructure for the physical world.",
    path: "/company/about",
  });
  renderPage(res, "company/about.html", {
    path: "/company/about",
    meta,
    jsonLd: buildPageJsonLd({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      path: "/company/about",
      breadcrumbs,
    }),
  });
});

for (const heroPage of developerHeroPages) {
  router.get(heroPage.path, (req, res) => {
    const meta = createMetadata({
      title: heroPage.seoTitle,
      description: heroPage.seoDescription,
      path: heroPage.path,
      image: heroPage.image,
    });

    const devPageMap = {
      overview: devPages.overview,
      documentation: devPages.documentation,
      "ai-engineer-program": devPages.aiEngineerProgram,
      "remote-access": devPages.remoteAccess,
      support: devPages.support,
    };

    const hasContent = Boolean(heroPage.contentView);
    const view = hasContent ? "pages/developers/page" : "pages/developer-hero";

    renderPage(res, view, {
      path: heroPage.path,
      meta,
      hero: heroPage,
      contentView: heroPage.contentView,
      devPage: hasContent ? devPageMap[heroPage.contentView] : undefined,
      devPrograms: heroPage.contentView === "overview" ? devPages.programs : undefined,
      breadcrumbs: heroPage.breadcrumbs,
      loadDeveloperHeroAssets: true,
      loadDevelopersAssets: hasContent || undefined,
      developerHeroImage: heroPage.image,
      jsonLd: buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: heroPage.path,
        breadcrumbs: heroPage.breadcrumbs,
      }),
    });
  });
}

const platformDedicatedPaths = new Set(["/platform/asnn-sdk", "/newsroom"]);

// Static pages from manifest
for (const page of staticPages) {
  if (developerHeroPathSet.has(page.path) || platformDedicatedPaths.has(page.path)) continue;

  router.get(page.path, (req, res) => {
    const { recognitionItems } = require("../content/recognition/index.js");
    const meta = createMetadata({ title: page.title, description: page.description, path: page.path });
    renderPage(res, page.comingSoon ? "pages/coming-soon" : page.view || "pages/standard", {
      path: page.path,
      meta,
      page,
      solutions,
      productList,
      recognitionItems,
      loadSolutionComingSoonAssets: page.comingSoon || undefined,
      loadLegalAssets: page.view === "pages/legal" || undefined,
      jsonLd: buildPageJsonLd({
        title: meta.title,
        description: meta.description,
        url: meta.url,
        path: page.path,
        breadcrumbs: page.hero?.breadcrumbs,
      }),
    });
  });
}

module.exports = router;
