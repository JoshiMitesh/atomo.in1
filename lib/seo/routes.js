const { productList } = require("../../content/products/index.js");
const { solutions } = require("../../content/solutions/index.js");
const { caseStudies } = require("../../content/case-studies/index.js");

function getCaseStudyRoutes() {
  return caseStudies.map((cs) => `/resources/case-studies/${cs.slug}`);
}

const EXCLUDED_FROM_SITEMAP = [
  "/resources/blogs/detail",
  "/newsroom/article",
  ...productList.flatMap((product) => [
    `/products/${product.slug}/prebook`,
    `/products/${product.slug}/prebook/confirmed`,
    `/products/${product.slug}/prebook/payment-failed`,
  ]),
];

const staticRoutes = [
  "/",
  "/edge-computing",
  "/platform",
  "/platform/atomicos",
  "/platform/asnn-sdk",
  "/platform/atomic-center",
  "/platform/atomo-orbit",
  "/platform/edge-hardware",
  "/platform/security",
  "/solutions",
  "/products",
  "/products/compare",
  "/developers",
  "/developers/documentation",
  "/developers/ai-engineer-program",
  "/developers/remote-access",
  "/support",
  "/company",
  "/company/about",
  "/company/founder-vision",
  "/company/leadership",
  "/company/advisors",
  "/company/governance",
  "/company/recognition",
  "/company/careers",
  "/company/team",
  "/resources",
  "/resources/case-studies",
  "/resources/blogs",
  "/resources/blogs/detail",
  "/newsroom",
  "/newsroom/article",
  "/press-kit",
  "/contact",
  "/privacy",
  "/terms",
];

function getAllRoutes() {
  return [
    ...staticRoutes,
    ...solutions.map((s) => `/solutions/${s.slug}`),
    ...productList.flatMap((p) => [
      `/products/${p.slug}`,
      ...(p.slug === "electron"
        ? [
            `/products/${p.slug}/prebook`,
            `/products/${p.slug}/prebook/payment-failed`,
          ]
        : []),
    ]),
    ...getCaseStudyRoutes(),
  ];
}

function getSitemapRoutes() {
  return getAllRoutes().filter((route) => !EXCLUDED_FROM_SITEMAP.includes(route));
}

module.exports = { staticRoutes, getAllRoutes, getSitemapRoutes, EXCLUDED_FROM_SITEMAP };
