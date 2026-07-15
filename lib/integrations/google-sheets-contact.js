const { googleContactScriptUrl } = require("../../config/contact");

const INTEREST_LABELS = {
  general: "General inquiry",
  enterprise: "Plan a deployment",
  product: "Product inquiry",
  partnership: "Partnership",
  developer: "Developer program",
  media: "Media inquiry",
  career: "Careers",
  support: "Technical support",
};

function getGoogleContactScriptUrl() {
  // Single source of truth — edit config/contact.js only.
  return googleContactScriptUrl || "";
}

function formatSubmission(submission, meta = {}) {
  return {
    timestamp: new Date().toISOString(),
    name: submission.name || "",
    company: submission.company || "",
    email: submission.email || "",
    phone: submission.phone || "",
    city: submission.city || "",
    country: submission.country || "",
    interest: submission.interest || "general",
    interestLabel: INTEREST_LABELS[submission.interest] || submission.interest || "",
    useCase: submission.useCase || "",
    source: "contact_form",
    ip: meta.ip || "",
  };
}

function parseGoogleResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isGoogleAuthError(status, text) {
  return (
    status === 401 ||
    status === 403 ||
    text.includes("accounts.google.com") ||
    (text.includes("Page not found") && !text.includes('"ok":true'))
  );
}

async function requestGoogleSheet(scriptUrl, payload) {
  const params = new URLSearchParams(payload);

  // GET works reliably with Google Apps Script "Anyone" deployments.
  const getUrl = `${scriptUrl}?${params.toString()}`;
  const getResponse = await fetch(getUrl, { method: "GET", redirect: "follow" });
  const getText = await getResponse.text().catch(() => "");
  const getJson = parseGoogleResponse(getText);

  if (getResponse.ok && getJson && getJson.saved) {
    return { ok: true, response: getText };
  }

  if (getResponse.ok && getJson && getJson.message && !getJson.saved) {
    throw new Error(
      "Google Script is live but not saving data. Paste latest code from scripts/google-apps-script/contact-form.gs and Deploy → New deployment."
    );
  }

  if (isGoogleAuthError(getResponse.status, getText)) {
    throw new Error(
      "Google Script URL is wrong or not public. Update config/contact.js with your latest Deploy → Web app URL (Anyone access)."
    );
  }

  // Fallback to POST for older deployments.
  const postResponse = await fetch(scriptUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    redirect: "follow",
  });
  const postText = await postResponse.text().catch(() => "");
  const postJson = parseGoogleResponse(postText);

  if (postResponse.ok && postJson && (postJson.saved || postJson.ok)) {
    return { ok: true, response: postText };
  }

  throw new Error(
    "Could not save to Google Sheet. Check config/contact.js has the latest Deploy URL from Apps Script."
  );
}

async function appendContactToGoogleSheet(submission, meta = {}) {
  const scriptUrl = getGoogleContactScriptUrl();
  if (!scriptUrl) {
    throw new Error("Google Sheet URL missing. Add it in config/contact.js.");
  }

  const payload = formatSubmission(submission, meta);
  return requestGoogleSheet(scriptUrl, payload);
}

module.exports = {
  INTEREST_LABELS,
  appendContactToGoogleSheet,
  formatSubmission,
  getGoogleContactScriptUrl,
};
