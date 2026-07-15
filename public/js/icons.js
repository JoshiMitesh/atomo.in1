(function () {
  "use strict";

  var ICON_SELECTOR = [
    'img[src*="/icons/"]',
    'img[src*="/section2icon/"]',
    'img[src*="/govern/"]',
    'img[src*="/about_page/"]',
    'img[src*="/device-spec/"]',
    'img[src*="/carrier_page/icon"]',
    'img[class*="icon"]',
    '[class*="__icon"] img',
    '[class*="-icon"] img',
    ".about-how-we-govern__item-icon",
    ".section-2-card-icon",
    ".section-3-industry-icon img",
    ".section-3-flow__icon img",
    ".section-4-card-icon img",
    ".section-5-card-icon img",
    ".about-ecosystem__icon img",
    ".about-why-now__card-icon-wrap img",
    ".about-journey__icon-wrap img",
    ".about-vm__badge img"
  ].join(",");

  function isDecorativeIcon(img) {
    if (!img || img.tagName !== "IMG") return false;
    if (img.closest(".site-header__logo-link")) return false;
    if (img.closest(".about-board__photo-wrap")) return false;
    if (img.closest(".about-leadership__media")) return false;
    if (img.closest(".board-bio-modal__photo-wrap")) return false;
    var w = parseInt(img.getAttribute("width") || "0", 10);
    var h = parseInt(img.getAttribute("height") || "0", 10);
    if (w > 0 && w <= 120 && h > 0 && h <= 120) return true;
    return /\/(icons|section2icon|govern|device-spec)\//.test(img.getAttribute("src") || "");
  }

  function fallbackSrc(src) {
    if (!src) return "";
    if (/\.webp(\?.*)?$/i.test(src)) return src.replace(/\.webp(\?.*)?$/i, ".png$1");
    return "";
  }

  function forceLoad(img) {
    if (!img || img.dataset.iconReady === "1") return;
    if (img.loading === "lazy") img.loading = "eager";
    if (!img.complete || img.naturalWidth === 0) {
      var src = img.currentSrc || img.getAttribute("src");
      if (src) img.src = src;
    }
    if (img.complete && img.naturalWidth > 0) img.dataset.iconReady = "1";
  }

  function bindFallback(img) {
    if (img.dataset.iconFallbackBound === "1") return;
    img.dataset.iconFallbackBound = "1";
    img.addEventListener(
      "error",
      function onError() {
        var next = fallbackSrc(img.getAttribute("src") || "");
        if (next && next !== img.getAttribute("src")) {
          img.setAttribute("src", next);
          return;
        }
        img.removeEventListener("error", onError);
      },
      { once: false }
    );
    img.addEventListener(
      "load",
      function () {
        img.dataset.iconReady = "1";
      },
      { once: true }
    );
  }

  function collectIcons() {
    return Array.prototype.filter.call(document.querySelectorAll(ICON_SELECTOR), isDecorativeIcon);
  }

  function ensureIconsLoad() {
    var icons = collectIcons();
    icons.forEach(bindFallback);

    if ("IntersectionObserver" in window) {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              forceLoad(entry.target);
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: "300px 0px", threshold: 0.01 }
      );
      icons.forEach(function (img) {
        if (img.dataset.iconReady !== "1") observer.observe(img);
      });
    } else {
      icons.forEach(forceLoad);
    }

    window.requestAnimationFrame(function () {
      icons.forEach(forceLoad);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureIconsLoad);
  } else {
    ensureIconsLoad();
  }

  window.addEventListener("pageshow", function (event) {
    if (event.persisted) {
      document.querySelectorAll('img[data-icon-ready="1"]').forEach(function (img) {
        delete img.dataset.iconReady;
      });
      ensureIconsLoad();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) ensureIconsLoad();
  });
})();
