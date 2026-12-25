function createHttpsRedirect({ canonicalOrigin, exemptPaths = ["/health"] }) {
  let origin;
  try {
    origin = new URL(canonicalOrigin);
  } catch {
    throw new Error("A valid canonical HTTPS origin is required.");
  }

  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("Canonical origin must be an HTTPS origin without a path.");
  }

  const destinationOrigin = origin.origin;
  const exempt = new Set(exemptPaths);

  return function enforceHttps(req, res, next) {
    if (exempt.has(req.path) || req.secure === true) return next();

    const requestPath = req.originalUrl || req.url || "/";
    return res.redirect(308, destinationOrigin + requestPath);
  };
}

module.exports = { createHttpsRedirect };
