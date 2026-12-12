const fs = require("fs");
const path = require("path");

const GATEWAY_URLS = Object.freeze({
  sandbox: "https://smartgateway.hdfcuat.bank.in",
  production: "https://smartgateway.hdfc.bank.in",
});

function resolveKeyPath(value) {
  if (!value) return null;
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value);
}

function getHdfcConfig(env = process.env) {
  const mode = String(env.HDFC_ENV || "sandbox").toLowerCase();
  const enabled = String(env.HDFC_ENABLED || "false").toLowerCase() === "true";
  const privateKeyPath = resolveKeyPath(env.HDFC_PRIVATE_KEY_PATH);
  const publicKeyPath = resolveKeyPath(env.HDFC_PUBLIC_KEY_PATH);
  const missing = [];

  if (!GATEWAY_URLS[mode]) missing.push("HDFC_ENV must be sandbox or production");
  if (!env.HDFC_MERCHANT_ID) missing.push("HDFC_MERCHANT_ID");
  if (!env.HDFC_KEY_UUID) missing.push("HDFC_KEY_UUID");
  if (!privateKeyPath || !fs.existsSync(privateKeyPath)) {
    missing.push("HDFC_PRIVATE_KEY_PATH (existing private key file)");
  }
  if (!publicKeyPath || !fs.existsSync(publicKeyPath)) {
    missing.push("HDFC_PUBLIC_KEY_PATH (existing HDFC public key file)");
  }

  const paymentPageClientId =
    env.HDFC_PAYMENT_PAGE_CLIENT_ID || (mode === "sandbox" ? "hdfcmaster" : "");
  if (!paymentPageClientId) missing.push("HDFC_PAYMENT_PAGE_CLIENT_ID");

  return {
    enabled,
    ready: enabled && missing.length === 0,
    mode,
    baseUrl: GATEWAY_URLS[mode] || null,
    merchantId: env.HDFC_MERCHANT_ID || null,
    paymentPageClientId: paymentPageClientId || null,
    keyUuid: env.HDFC_KEY_UUID || null,
    privateKeyPath,
    publicKeyPath,
    missing: enabled ? missing : ["Set HDFC_ENABLED=true after merchant onboarding and configuration"],
  };
}

module.exports = { GATEWAY_URLS, getHdfcConfig };