const fs = require("fs");
const path = require("path");

const LEGACY_PRODUCTS = {
  electron: {
    folder: "electron_page",
    file: "electron.html",
    assetPrefix: "/electron_page",
  },
  proton: {
    folder: "proton_page",
    file: "proton.html",
    assetPrefix: "/proton_page",
  },
  neutron: {
    folder: "neutron_page",
    file: "neutron.html",
    assetPrefix: "/neutron_page",
  },
};

function absolutizeAssetUrls(html, assetPrefix) {
  return html
    .replace(
      /href="(?!https?:\/\/|\/\/|\/|#|mailto:|tel:|javascript:)([^"]+)"/gi,
      `href="${assetPrefix}/$1"`,
    )
    .replace(/src="(?!https?:\/\/|\/\/|\/|data:)([^"]+)"/gi, `src="${assetPrefix}/$1"`);
}

function loadLegacyProductPage(slug) {
  const config = LEGACY_PRODUCTS[slug];
  if (!config) return null;

  const filePath = path.join(__dirname, "..", config.folder, config.file);
  const html = fs.readFileSync(filePath, "utf8");
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const headHtml = headMatch ? headMatch[1] : "";

  const styleBlocks = (headHtml.match(/<style[\s\S]*?<\/style>/gi) || []).join("\n");

  const linkTags = (headHtml.match(/<link[^>]+>/gi) || [])
    .filter((tag) => /rel=["']stylesheet["']/i.test(tag))
    .map((tag) => absolutizeAssetUrls(tag, config.assetPrefix))
    .join("\n");

  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let bodyHtml = bodyMatch ? bodyMatch[1] : "";
  bodyHtml = absolutizeAssetUrls(bodyHtml, config.assetPrefix);

  // Shared product purchase actions: a disabled availability badge and a
  // functional link into the product-specific pre-booking UI.
  bodyHtml = bodyHtml.replace(
    /<button([^>]*class=["'][^"']*price-button[^"']*["'][^>]*)>([\s\S]*?)<\/button>/i,
    '<button$1 type="button" disabled aria-disabled="true">Coming Soon!</button>',
  );
  bodyHtml = bodyHtml.replace(
    /<button([^>]*class=["'][^"']*buy-button[^"']*["'][^>]*)>([\s\S]*?)<\/button>/i,
    function (_match, attributes) {
      // Remove the legacy "buy" ID so the old email-modal/payment script
      // cannot intercept the new pre-booking navigation.
      const cleanAttributes = attributes.replace(/\\s+id=["']buy["']/i, "");
      return '<a' + cleanAttributes + ' href="/products/' + slug + '/prebook">Buy</a>';
    },
  );

  const layoutFixes = `<style>
  html:has(body.legacy-product-layout) {
    overflow: hidden;
    height: 100%;
  }

  body.legacy-product-layout {
    overflow: hidden !important;
    height: 100vh;
    min-height: 100vh;
    display: block;
    background-color: #ffffff;
  }

  body.legacy-product-layout .legacy-product-scroll {
    position: fixed;
    top: var(--nav-height, 60px);
    left: 0;
    right: 0;
    bottom: 0;
    overflow-x: hidden;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-gutter: stable;
    background-color: #ffffff;
  }

  body.legacy-product-layout #main-content {
    flex: none;
    min-height: 100%;
  }

  body.legacy-product-layout .legacy-product-page #first-page {
    margin-top: 0;
    height: calc(100vh - var(--nav-height, 60px));
    min-height: calc(100vh - var(--nav-height, 60px));
    padding-top: 0 !important;
  }

  /* Hero title + subtitle — modest lift toward navbar, all breakpoints */
  body.legacy-product-layout .legacy-product-page .matter-content {
    top: clamp(1.25rem, 5.5vh, 2.75rem) !important;
    height: auto !important;
  }

  body.legacy-product-layout .legacy-product-page #main-title {
    line-height: 1.15 !important;
  }

  body.legacy-product-layout .legacy-product-page #subtitle {
    padding-top: 0.65rem !important;
    line-height: 1.35 !important;
  }

  @media (max-width: 1180px) {
    body.legacy-product-layout .legacy-product-page .matter-content {
      top: clamp(1rem, 4vh, 2rem) !important;
    }
  }

  @media (max-width: 768px) {
    body.legacy-product-layout .legacy-product-page .matter-content {
      top: clamp(0.85rem, 3.5vh, 1.75rem) !important;
    }

    body.legacy-product-layout .legacy-product-page #subtitle {
      padding-top: 0.35rem !important;
    }
  }

  @media (max-width: 480px) {
    body.legacy-product-layout .legacy-product-page .matter-content {
      top: clamp(0.75rem, 2.5vh, 1.25rem) !important;
    }
  }

  body.legacy-product-layout .legacy-product-page #sixth-page {
    display: none;
  }

  /* ── Home-theme match: colors, fonts, buttons for Electron/Proton/Neutron ── */
  body.legacy-product-layout {
    --primary-color: #f97316;
    --secondary-color: #ea580c;
    --accent-color: #f97316;
    --text-dark: #3c3c3c;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }

  body.legacy-product-layout h1,
  body.legacy-product-layout h2,
  body.legacy-product-layout h3,
  body.legacy-product-layout h4,
  body.legacy-product-layout p,
  body.legacy-product-layout a,
  body.legacy-product-layout button,
  body.legacy-product-layout li {
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }

  /* Section headings match home typography */
  body.legacy-product-layout .headingg {
    color: #3c3c3c;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  body.legacy-product-layout #main-title {
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  /* Primary CTA — home orange */
  body.legacy-product-layout .price-button {
    background-color: #f97316 !important;
    color: #ffffff !important;
    border-color: #f97316 !important;
  }

  body.legacy-product-layout .price-button:hover {
    background-color: #ea580c !important;
  }

  /* Secondary / outline CTA — orange outline */
  body.legacy-product-layout .buy-button,
  body.legacy-product-layout .action-button {
    background-color: #ffffff !important;
    color: #f97316 !important;
    border-color: #f97316 !important;
  }

  body.legacy-product-layout .buy-button:hover,
  body.legacy-product-layout .action-button:hover {
    background-color: #f97316 !important;
    color: #ffffff !important;
  }

  /* Slider round controls hover accent */
  body.legacy-product-layout .round-button:hover {
    background-color: #f97316 !important;
    color: #ffffff !important;
    border-color: #f97316 !important;
  }

  /* AI link / gradient text — home orange gradient */
  body.legacy-product-layout .ai-link {
    background: linear-gradient(45deg, #fb923c, #f97316) !important;
    -webkit-background-clip: text !important;
    background-clip: text !important;
    -webkit-text-fill-color: transparent !important;
  }

  /* Explore product section — image, buttons, specs (all breakpoints) */
  body.legacy-product-layout .legacy-product-page #third-page {
    height: auto !important;
    min-height: auto !important;
    margin-top: 0 !important;
    padding: 1.5rem 1.25rem 2rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
  }

  body.legacy-product-layout .legacy-product-page #third-page .product-container {
    position: relative;
    top: 0;
    width: 100%;
    max-width: 30rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
  }

  body.legacy-product-layout .legacy-product-page #third-page .product-image {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
  }

  body.legacy-product-layout .legacy-product-page #third-page .product-logo {
    position: relative !important;
    bottom: auto !important;
    width: min(100%, 22rem) !important;
    height: auto !important;
    max-height: none;
    object-fit: contain;
  }

  body.legacy-product-layout .legacy-product-page #third-page .price-section {
    margin-top: 0 !important;
    position: relative !important;
    padding-bottom: 0 !important;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
  }

  body.legacy-product-layout .legacy-product-page #third-page .price-button,
  body.legacy-product-layout .legacy-product-page #third-page .buy-button,
  body.legacy-product-layout .legacy-product-page #third-page .action-button {
    flex: 1 1 0;
    min-width: 0;
    width: auto !important;
    height: auto !important;
    padding: 0.7rem 1.25rem !important;
    border-radius: 9999px !important;
    font-size: 0.9375rem !important;
    font-weight: 600;
    margin: 0 !important;
    border-width: 2px;
    border-style: solid;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-labels {
    width: 100%;
    max-width: 100%;
    padding: 0;
    display: flex;
    justify-content: center;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-label-list {
    margin-bottom: 0 !important;
    gap: 1.125rem;
    align-items: stretch;
    padding: 0;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-label-list li {
    display: grid;
    grid-template-columns: 1.5rem 5.25rem 1fr;
    align-items: center;
    gap: 0.625rem;
    width: 100%;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-icon {
    width: 1.5rem;
    height: 1.5rem;
    margin-right: 0;
    flex-shrink: 0;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-icon img {
    width: 1.5rem;
    height: 1.5rem;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-label {
    font-size: 1.125rem;
    font-weight: 600;
    color: #3c3c3c;
    width: auto;
    min-width: 0;
    text-align: left;
  }

  body.legacy-product-layout .legacy-product-page #third-page .spec-desc {
    font-size: 0.9375rem;
    font-weight: 400;
    color: #6b7280;
    text-align: center;
    display: block;
    margin-left: 0;
    padding-left: 0;
  }

  body.legacy-product-layout .legacy-product-page #second-page .slide {
    position: relative;
    display: flex;
    align-items: stretch;
  }

  body.legacy-product-layout .legacy-product-page #second-page .slide-img {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  body.legacy-product-layout .legacy-product-page #second-page .slide-content {
    position: absolute !important;
    top: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    left: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    justify-content: center !important;
    align-items: flex-start;
    padding: 1.25rem 1.5rem !important;
    z-index: 2;
    pointer-events: none;
  }

  /* ── Large screens: compact layout, less empty space ── */
  @media (min-width: 1200px) {
    body.legacy-product-layout .legacy-product-page .headingg {
      max-width: min(96vw, 1600px);
      margin-left: auto;
      margin-right: auto;
      padding-left: clamp(1.25rem, 2.5vw, 2.5rem) !important;
      padding-right: clamp(1.25rem, 2.5vw, 2.5rem) !important;
      padding-top: 2rem !important;
      padding-bottom: 0.75rem !important;
      box-sizing: border-box;
    }

    /* Get to know carousel */
    body.legacy-product-layout .legacy-product-page #second-page {
      height: auto !important;
      min-height: auto !important;
      max-width: min(96vw, 1600px);
      margin-left: auto;
      margin-right: auto;
      padding: 0 clamp(1.25rem, 2.5vw, 2.5rem) 1.5rem;
      overflow: hidden;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slides-wrapper {
      width: 100%;
      padding: 0;
      overflow: hidden;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slides-container {
      height: auto !important;
      gap: 1rem;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slide {
      width: calc((100% - 3rem) / 4) !important;
      height: auto !important;
      min-height: 0;
      aspect-ratio: 3 / 4;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slide-content {
      justify-content: center !important;
      padding: 1rem 1.25rem !important;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slide-content h3 {
      white-space: normal !important;
      overflow: visible !important;
      text-overflow: unset !important;
      font-size: 1.0625rem;
      line-height: 1.35;
      margin-bottom: 0.5rem;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slide-content p {
      font-size: 0.875rem;
      line-height: 1.45;
      max-width: 100% !important;
    }

    body.legacy-product-layout .legacy-product-page #second-page .slider-controls-container {
      position: relative;
      bottom: auto;
      right: auto;
      width: 100%;
      justify-content: flex-end;
      margin-top: 0.75rem;
      padding-right: 0;
    }

    /* Explore — wider container on large screens */
    body.legacy-product-layout .legacy-product-page #third-page .product-container {
      max-width: 34rem;
    }

    body.legacy-product-layout .legacy-product-page #third-page .product-logo {
      width: min(100%, 26rem) !important;
    }

    body.legacy-product-layout .legacy-product-page #third-page .price-section {
      max-width: 24rem;
    }

    body.legacy-product-layout .legacy-product-page #third-page .spec-label-list li {
      grid-template-columns: 1.5rem 6rem 1fr;
      gap: 0.75rem;
    }

    /* Why / feature carousel */
    body.legacy-product-layout .legacy-product-page #fourth-page {
      max-width: min(96vw, 1600px);
      margin-left: auto;
      margin-right: auto;
      min-height: auto !important;
      padding: 0.5rem clamp(1.25rem, 2.5vw, 2.5rem) 2rem;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .features-slider-container {
      width: 100%;
      padding: 0;
      overflow: hidden;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .features-slider {
      padding: 0;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .feature-slide {
      flex: 0 0 calc(25% - 0.75rem) !important;
      width: auto !important;
      height: auto !important;
      min-height: 14rem;
      margin: 0 0.375rem;
      padding: 1.25rem 1rem;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .feature-title {
      font-size: 1.125rem;
      margin-bottom: 0.5rem;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .feature-desc {
      font-size: 0.875rem !important;
      line-height: 1.5;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .slider-controls-container1 {
      width: 100%;
      padding-right: 0;
      margin-top: 0.75rem;
    }

    body.legacy-product-layout .legacy-product-page #second-page .w-full,
    body.legacy-product-layout .legacy-product-page .w-full {
      padding-top: 0 !important;
    }
  }

  @media (min-width: 1536px) {
    body.legacy-product-layout .legacy-product-page .headingg,
    body.legacy-product-layout .legacy-product-page #second-page,
    body.legacy-product-layout .legacy-product-page #fourth-page {
      max-width: min(94vw, 1680px);
    }

    body.legacy-product-layout .legacy-product-page #second-page .slide {
      width: calc((100% - 4rem) / 5) !important;
      aspect-ratio: 3 / 4;
    }

    body.legacy-product-layout .legacy-product-page #third-page .product-logo {
      width: min(100%, 28rem) !important;
    }

    body.legacy-product-layout .legacy-product-page #fourth-page .feature-slide {
      flex: 0 0 calc(20% - 0.75rem) !important;
      min-height: 13rem;
    }
  }
</style>`;

  return {
    headExtras: [linkTags, styleBlocks, layoutFixes].filter(Boolean).join("\n"),
    bodyHtml,
  };
}

function isLegacyProductSlug(slug) {
  return Object.prototype.hasOwnProperty.call(LEGACY_PRODUCTS, slug);
}

module.exports = { LEGACY_PRODUCTS, loadLegacyProductPage, isLegacyProductSlug };
