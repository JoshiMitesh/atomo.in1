const crypto = require("crypto");
const Razorpay = require("razorpay");
const {
  ADVANCE_PAYMENT_CENTS,
  CURRENCY,
} = require("./prebooking");

function describeRazorpayError(error) {
  if (!error || typeof error !== "object") {
    return { type: typeof error, message: String(error ?? "Unknown error") };
  }

  const response = error.response || {};
  const data = response.body || response.data || {};
  const details = data.error || data;

  return {
    type: error.name || "Error",
    message: error.message || "No error message",
    status: error.statusCode || response.statusCode || response.status || null,
    code: details.code || error.code || null,
    description: details.description || error.description || null,
  };
}

function validateQuantity(value) {
  const quantity = Number(value);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    throw new Error("Quantity must be a whole number between 1 and 99.");
  }
  return quantity;
}

function calculateAmount(quantity) {
  return ADVANCE_PAYMENT_CENTS * validateQuantity(quantity);
}

function getRazorpayConfig(env = process.env) {
  const mode = String(env.RAZORPAY_MODE || "test").toLowerCase();
  const enabled = String(env.RAZORPAY_ENABLED || "false").toLowerCase() === "true";
  const keyId = env.RAZORPAY_KEY_ID || "";
  const keySecret = env.RAZORPAY_KEY_SECRET || "";
  const currency = String(env.RAZORPAY_CURRENCY || "USD").toUpperCase();

  if (!["test", "live"].includes(mode)) {
    throw new Error("RAZORPAY_MODE must be test or live.");
  }
  if (currency !== CURRENCY) {
    throw new Error("Atomo pre-booking payments must use USD.");
  }

  if (enabled) {
    if (!keyId || !keySecret) {
      throw new Error("Razorpay credentials are not configured.");
    }
    if (mode === "test" && !keyId.startsWith("rzp_test_")) {
      throw new Error("Test mode requires a Razorpay Test Mode Key ID.");
    }
    if (mode === "live" && !keyId.startsWith("rzp_live_")) {
      throw new Error("Live mode requires a Razorpay Live Mode Key ID.");
    }
  }

  return { enabled, mode, keyId, keySecret, currency };
}

function getPublicRazorpayConfig() {
  const config = getRazorpayConfig();
  return {
    enabled: config.enabled,
    mode: config.mode,
    keyId: config.enabled ? config.keyId : "",
  };
}

function getRazorpayClient() {
  const config = getRazorpayConfig();
  return {
    config,
    client: new Razorpay({
      key_id: config.keyId,
      key_secret: config.keySecret,
    }),
  };
}

function isValidPaymentSignature({ orderId, paymentId, signature, secret }) {
  if (
    typeof orderId !== "string" ||
    typeof paymentId !== "string" ||
    typeof signature !== "string" ||
    typeof secret !== "string" ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();

  const received = Buffer.from(signature, "hex");
  return received.length === expected.length &&
    crypto.timingSafeEqual(expected, received);
}

function isValidWebhookSignature({ rawBody, signature, secret }) {
  if (
    !Buffer.isBuffer(rawBody) ||
    typeof signature !== "string" ||
    typeof secret !== "string" ||
    !secret ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest();

  const received = Buffer.from(signature, "hex");

  return received.length === expected.length &&
    crypto.timingSafeEqual(expected, received);
}

function createReceipt() {
  return `atomo_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

module.exports = {
  validateQuantity,
  calculateAmount,
  getRazorpayConfig,
  getPublicRazorpayConfig,
  getRazorpayClient,
  describeRazorpayError,
  isValidPaymentSignature,
  isValidWebhookSignature,
  createReceipt,
};
