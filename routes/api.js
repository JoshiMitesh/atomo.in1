const express = require("express");
const fs = require("fs");
const path = require("path");
const { rateLimit } = require("../lib/security/rate-limit");
const { loadBlogsList, loadBlogBySlugOrId } = require("../lib/blogs-data");

const router = express.Router();

function loadPubNews() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, "..", "news", "pub_news.json"), "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

router.get("/news", (req, res) => {
  res.json(loadPubNews());
});

router.get("/news/:id", (req, res) => {
  const item = loadPubNews().find((entry) => String(entry.id) === String(req.params.id));
  if (!item) {
    return res.status(404).json({ error: "News article not found." });
  }
  return res.json(item);
});

router.get("/blogs", (req, res) => {
  const blogs = loadBlogsList();
  if (!blogs.length) {
    return res.status(503).json({ error: "Blog data not available. Run: node scripts/sync-blogs.js" });
  }
  return res.json(blogs);
});

router.get("/blogs/:slugOrId", (req, res) => {
  const blog = loadBlogBySlugOrId(req.params.slugOrId);
  if (!blog) {
    return res.status(404).json({ error: "Blog not found." });
  }
  return res.json(blog);
});

const { contactApiSchema } = require("../lib/validation/contact");
const { appendContactToGoogleSheet } = require("../lib/integrations/google-sheets-contact");

const { getClientIp } = require("../lib/security/client-ip");

router.post("/contact", async (req, res) => {
  const ip = getClientIp(req);
  const limit = rateLimit({ key: `contact:${ip}`, limit: 5, windowMs: 15 * 60 * 1000 });

  if (!limit.success) {
    return res.status(429).json({
      error: "Too many requests. Please try again later.",
      retryAfter: Math.ceil((limit.resetAt - Date.now()) / 1000),
    });
  }

  const parsed = contactApiSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed.",
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const { website, ...submission } = parsed.data;
  if (website && website.length > 0) {
    return res.json({ ok: true });
  }

  try {
    await appendContactToGoogleSheet(submission, { ip });
    return res.json({ ok: true });
  } catch (error) {
    console.error("[contact] Failed to save submission:", error);
    return res.status(503).json({
      error: error.message || "Unable to send message. Please try again in a few minutes.",
      hint: "Update Google Apps Script from scripts/google-apps-script/contact-form.gs, then Deploy → New deployment.",
    });
  }
});


const { getProduct } = require("../content/products");
const {
  calculateAmount,
  getRazorpayClient,
  isValidPaymentSignature,
  isValidWebhookSignature,
  createReceipt,
  validateQuantity,
} = require("../lib/payments/razorpay");

const { createBookingAccessToken } = require("../lib/payments/booking-access");
const { getElectronPricing } = require("../lib/payments/product-pricing");
const { sendAdvanceInvoiceEmail } = require("../lib/payments/gmail-invoice");

const {
  createPendingBooking,
  getBookingByOrderId,
  recordCapturedPayment,
  processCapturedWebhook,
  claimCheckoutRequest,
  releaseCheckoutRequest,
  createBookingReference,
} = require("../lib/payments/booking-store");

function paymentFeatureEnabled() {
  return String(process.env.RAZORPAY_ENABLED || "false").toLowerCase() === "true";
}

function paymentRateLimit(req, action, limit) {
  const result = rateLimit({
    key: `razorpay:${action}:${getClientIp(req)}`,
    limit,
    windowMs: 15 * 60 * 1000,
  });
  return result;
}

router.post("/create-order", async (req, res) => {
  const limit = paymentRateLimit(req, "create", 10);
  if (!limit.success) return res.status(429).json({ error: "Too many checkout attempts. Please try again later." });
  if (!paymentFeatureEnabled()) return res.status(503).json({ error: "Online pre-booking is not enabled yet." });

  const idempotencyKey = req.get("Idempotency-Key");
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
    return res.status(400).json({ error: "A valid checkout request key is required. Please refresh checkout and try again." });
  }

  const productSlug = String(req.body?.product_slug || "").trim().toLowerCase();
  const product = getProduct(productSlug);
  if (!product) return res.status(400).json({ error: "Please select a valid Atomo product." });
  if (product.slug !== "electron") {
    return res.status(403).json({ error: "Pre-booking is currently available only for Electron." });
  }

  const rawPhone = String(req.body?.customer?.contact || "").trim();
  const normalizedPhone = /^\+[1-9][0-9 ()-]*$/.test(rawPhone)
    ? `+${rawPhone.slice(1).replace(/[ ()-]/g, "")}`
    : "";
  const customer = {
    customerName: String(req.body?.customer?.name || "").trim(),
    customerEmail: String(req.body?.customer?.email || "").trim().toLowerCase(),
    customerPhone: normalizedPhone,
    company: String(req.body?.customer?.company || "").trim(),
    gstin: String(req.body?.customer?.gstin || "").trim().toUpperCase(),
    billingAddress: String(req.body?.customer?.billing_address || "").trim(),
    shippingAddress: String(req.body?.customer?.shipping_address || "").trim(),
  };

  const invalidFields = [];
  if (customer.customerName.length < 2 || customer.customerName.length > 120) invalidFields.push("name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.customerEmail) || customer.customerEmail.length > 254) invalidFields.push("email");
  if (!/^\+[1-9][0-9]{7,14}$/.test(customer.customerPhone)) invalidFields.push("phone");
  if (customer.company.length > 160) invalidFields.push("company");
  if (customer.gstin.length > 20) invalidFields.push("GSTIN");
  if (customer.billingAddress.length < 10 || customer.billingAddress.length > 500) invalidFields.push("billing address");
  if (customer.shippingAddress.length < 10 || customer.shippingAddress.length > 500) invalidFields.push("shipping address");
  if (invalidFields.length) return res.status(400).json({ error: `Please check these fields: ${invalidFields.join(", ")}.` });

  let quantity;
  let amount;
  let pricing;
  try {
    quantity = validateQuantity(req.body?.quantity);
    pricing = getElectronPricing(req.body?.coupon_code || "", quantity);
    amount = calculateAmount(quantity);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const requestHash = require("crypto").createHash("sha256").update(JSON.stringify({
    productSlug: product.slug, quantity, pricing, customer,
  })).digest("hex");

  let claim;
  try {
    claim = claimCheckoutRequest({ idempotencyKey, requestHash });
  } catch (error) {
    console.error("[prebooking] Unable to claim checkout request:", error.message);
    return res.status(503).json({ error: "Checkout is temporarily unavailable. Please try again." });
  }
  if (claim.status === "conflict") {
    return res.status(409).json({ error: "This checkout request key was already used with different details. Refresh checkout and try again." });
  }
  if (claim.status === "processing") {
    return res.status(409).json({ error: "This checkout request is already being processed. Please wait a moment before retrying." });
  }
  if (claim.status === "completed") {
    return res.status(200).json({ ...claim.response, idempotent_replay: true });
  }

  let razorpayOrderCreationAttempted = false;
  try {
    const { client, config } = getRazorpayClient();
    // A timeout can happen after Razorpay created the order but before its response arrived.
    // Keep the key claimed after any request attempt to avoid creating a second payable order.
    razorpayOrderCreationAttempted = true;
    const order = await client.orders.create({
      amount, currency: config.currency, receipt: createReceipt(),
      notes: {
        purpose: "atomo_prebooking", product_slug: product.slug,
        product_name: product.name, quantity: String(quantity),
        advance_per_unit: String(calculateAmount(1)),
      },
    });
    const bookingReference = createBookingReference();
    const responseBody = {
      order_id: order.id, booking_reference: bookingReference,
      amount: order.amount, currency: order.currency, key_id: config.keyId,
      product_name: product.name, quantity,
      advance_per_unit: calculateAmount(1),
      product_pricing: {
        product_unit_price_minor: pricing.productUnitPriceMinor,
        coupon_code: pricing.couponCode,
        discount_percent: pricing.discountPercent,
        discount_unit_minor: pricing.discountUnitMinor,
        discounted_unit_price_minor: pricing.discountedUnitPriceMinor,
        balance_unit_minor: pricing.balanceUnitMinor,
        product_total_minor: pricing.productTotalMinor,
        discount_total_minor: pricing.discountTotalMinor,
        discounted_total_minor: pricing.discountedTotalMinor,
        advance_total_minor: pricing.advanceTotalMinor,
        balance_total_minor: pricing.balanceTotalMinor,
      },
    };

    createPendingBooking({
      orderId: order.id, productSlug: product.slug, productName: product.name,
      quantity, amount, currency: config.currency, pricing, bookingReference,
      idempotencyKey, idempotencyResponse: responseBody, ...customer,
    });
    return res.status(201).json(responseBody);
  } catch (error) {
    // Once Razorpay has created an order, keep the idempotency claim locked.
    // Releasing it could create a second payable order if local persistence failed.
    if (!razorpayOrderCreationAttempted) {
      try { releaseCheckoutRequest(idempotencyKey); }
      catch (releaseError) {
        console.error("[prebooking] Unable to release checkout request:", releaseError.message);
      }
    }
    console.error("[razorpay] Order creation failed:", require("../lib/payments/razorpay").describeRazorpayError(error));
    return res.status(502).json({
      error: razorpayOrderCreationAttempted
        ? "We could not safely confirm whether Razorpay created your order. Do not retry with a new checkout. Please contact Atomo support."
        : "Unable to start checkout. Please try again.",
    });
  }
});

router.post("/verify-payment", async (req, res) => {
  const limit = paymentRateLimit(req, "verify", 20);
  if (!limit.success) {
    return res.status(429).json({ error: "Too many verification attempts. Please try again later." });
  }

  if (!paymentFeatureEnabled()) {
    return res.status(503).json({ error: "Online pre-booking is not enabled yet." });
  }

  const orderId = String(req.body?.razorpay_order_id || "");
  const paymentId = String(req.body?.razorpay_payment_id || "");
  const signature = String(req.body?.razorpay_signature || "");

  if (
    !/^order_[A-Za-z0-9]+$/.test(orderId) ||
    !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return res.status(400).json({ error: "Invalid payment verification details." });
  }

  try {
    const { client, config } = getRazorpayClient();

    if (!isValidPaymentSignature({
      orderId,
      paymentId,
      signature,
      secret: config.keySecret,
    })) {
      return res.status(400).json({ error: "Payment signature verification failed." });
    }

    // Fetch both records from Razorpay; never trust browser-supplied amounts.
    const order = await client.orders.fetch(orderId);
    const payment = await client.payments.fetch(paymentId);

    const notes = order.notes || {};
    const product = getProduct(String(notes.product_slug || ""));
    const quantity = Number(notes.quantity);
    const expectedAmount = product ? calculateAmount(quantity) : 0;

    if (
      order.id !== orderId ||
      payment.id !== paymentId ||
      !product ||
      product.slug !== "electron" ||
      notes.purpose !== "atomo_prebooking" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      order.amount !== expectedAmount ||
      order.currency !== config.currency ||
      payment.order_id !== orderId ||
      payment.amount !== expectedAmount ||
      payment.currency !== config.currency
    ) {
      return res.status(400).json({ error: "The payment does not match this pre-booking order." });
    }

    if (payment.status !== "captured" || order.status !== "paid") {
      return res.status(409).json({
        verified: false,
        payment_status: payment.status,
        error: "Payment has not been captured yet. Please contact Atomo if money was deducted.",
      });
    }

    const booking = getBookingByOrderId(orderId);
    if (
      !booking ||
      booking.productSlug !== product.slug ||
      booking.productName !== product.name ||
      booking.quantity !== quantity ||
      booking.amount !== expectedAmount ||
      booking.currency !== config.currency
    ) {
      return res.status(409).json({
        verified: false,
        error: "No matching saved booking was found. Please contact Atomo before retrying.",
      });
    }

    const savedPayment = recordCapturedPayment({
      orderId,
      paymentId,
      amount: payment.amount,
      currency: payment.currency,
    });

    // Payment is already verified and persisted. Email failure must not undo checkout.
    try {
      await sendAdvanceInvoiceEmail(savedPayment.bookingReference);
    } catch (emailError) {
      console.error("[invoice-email] Unable to send verified invoice:", emailError.message);
    }

    const accessToken = createBookingAccessToken(
      savedPayment.bookingReference,
      config.keySecret
    );
    const successUrl =
      `/products/${encodeURIComponent(product.slug)}/prebook/success` +
      `?reference=${encodeURIComponent(savedPayment.bookingReference)}` +
      `&token=${encodeURIComponent(accessToken)}`;

    return res.json({
      verified: true,
      success_url: successUrl,
      payment_status: "captured",
      payment_id: payment.id,
      order_id: order.id,
      booking_reference: savedPayment.bookingReference,
      booking_status: savedPayment.bookingStatus,
      advance_credit_status: savedPayment.advanceCreditStatus,
      product: product.name,
      quantity,
      amount: expectedAmount,
      currency: config.currency,
      message: "Payment verified and booking recorded. Atomo confirmation is pending.",
    });
  } catch (error) {
    console.error("[razorpay] Payment verification failed:", error.message);
    return res.status(502).json({
      error: "Unable to verify payment with Razorpay. Please contact Atomo before retrying.",
    });
  }
});


// Razorpay server-to-server payment webhook.
router.post("/razorpay/webhook", async (req, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"];
  const eventId = req.headers["x-razorpay-event-id"];

  console.log("[razorpay] Webhook received:", {
    hasRawBody: Buffer.isBuffer(req.rawBody),
    rawBodyLength: req.rawBody?.length || 0,
    hasSignature: typeof signature === "string",
    hasEventId: typeof eventId === "string",
  });

  if (!webhookSecret) {
    console.error("[razorpay] Webhook secret is not configured.");
    return res.status(503).json({ error: "Webhook is not configured." });
  }

  if (
    !Buffer.isBuffer(req.rawBody) ||
    !isValidWebhookSignature({
      rawBody: req.rawBody,
      signature,
      secret: webhookSecret,
    })
  ) {
    console.error("[razorpay] Webhook rejected: signature validation failed.");
    return res.status(400).json({ error: "Invalid webhook signature." });
  }

  if (
    typeof eventId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(eventId)
  ) {
    console.error("[razorpay] Webhook rejected: invalid event ID.");
    return res.status(400).json({ error: "Invalid webhook event ID." });
  }

  let event;
  try {
    event = JSON.parse(req.rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ error: "Invalid webhook payload." });
  }

  const eventType = event?.event;

  if (eventType === "payment_link.paid") {
    try {
      const linkEntity = event?.payload?.payment_link?.entity;
      const paymentEntity = event?.payload?.payment?.entity;
      const result = await require("../lib/payments/balance-payment").processBalancePaymentWebhook({
        eventId,
        eventType,
        paymentLinkId: linkEntity?.id,
        paymentId: paymentEntity?.id,
      });
      return res.json({ received: true, duplicate: result.duplicate, booking_reference: result.bookingReference, payment_status: "paid" });
    } catch (error) {
      console.error("[razorpay] Balance payment webhook processing failed:", error.message);
      return res.status(500).json({ error: "Unable to verify final-balance payment. Please retry delivery." });
    }
  }

  // Acknowledge valid but unrelated events without processing them.
  if (!["payment.captured", "order.paid"].includes(eventType)) {
    return res.json({ received: true, ignored: true });
  }

  const paymentEntity = event?.payload?.payment?.entity;
  const paymentId = paymentEntity?.id;
  const orderId = paymentEntity?.order_id;

  if (
    typeof paymentId !== "string" ||
    !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
    typeof orderId !== "string" ||
    !/^order_[A-Za-z0-9]+$/.test(orderId)
  ) {
    return res.status(400).json({ error: "Invalid payment event details." });
  }

  try {
    if (!paymentFeatureEnabled()) {
      return res.status(503).json({ error: "Payment processing is disabled." });
    }

    const { client, config } = getRazorpayClient();

    // Fetch authoritative records from Razorpay, not just the webhook payload.
    const [order, payment] = await Promise.all([
      client.orders.fetch(orderId),
      client.payments.fetch(paymentId),
    ]);

    const notes = order.notes || {};

    const product = getProduct(String(notes.product_slug || ""));
    const quantity = Number(notes.quantity);
    const expectedAmount = product ? calculateAmount(quantity) : 0;

    if (
      order.id !== orderId ||
      payment.id !== paymentId ||
      payment.order_id !== orderId ||
      !product ||
      product.slug !== "electron" ||
      notes.purpose !== "atomo_prebooking" ||
      notes.product_name !== product.name ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      order.amount !== expectedAmount ||
      payment.amount !== expectedAmount ||
      order.currency !== config.currency ||
      payment.currency !== config.currency
    ) {
      console.error("[razorpay] Webhook payment does not match its order.");
      return res.status(400).json({
        error: "Payment does not match the pre-booking order.",
      });
    }

    if (payment.status !== "captured" || order.status !== "paid") {
      // Acknowledge the event; a later captured/paid event can update the booking.
      return res.json({
        received: true,
        ignored: true,
        reason: "Payment is not yet captured and paid.",
      });
    }

    const booking = getBookingByOrderId(orderId);

    if (
      !booking ||
      booking.productSlug !== product.slug ||
      booking.productName !== product.name ||
      booking.quantity !== quantity ||
      booking.amount !== expectedAmount ||
      booking.currency !== config.currency
    ) {
      console.error("[razorpay] No matching saved booking for webhook order.");
      // Return a server error so Razorpay can retry delivery.
      return res.status(500).json({
        error: "Matching booking is not available yet.",
      });
    }

    const result = processCapturedWebhook({
      eventId,
      eventType,
      orderId,
      paymentId,
      amount: payment.amount,
      currency: payment.currency,
      productSlug: product.slug,
      productName: product.name,
      quantity,
    });

    try {
      await sendAdvanceInvoiceEmail(result.bookingReference || booking.bookingReference);
    } catch (emailError) {
      console.error("[invoice-email] Unable to send verified invoice from webhook:", emailError.message);
    }

    return res.json({
      received: true,
      duplicate: result.duplicate,
      booking_reference: result.bookingReference,
      payment_status: result.paymentStatus,
    });
  } catch (error) {
    const safeFields = (value) => {
      if (!value || typeof value !== "object") return value;
      const result = {};
      for (const key of ["code", "description", "source", "step", "reason", "field", "statusCode"]) {
        if (value[key] !== undefined) result[key] = value[key];
      }
      return result;
    };

    console.error("[razorpay] Webhook processing failed:", {
      errorType: typeof error,
      errorName: error?.name,
      errorMessage: error?.message,
      errorKeys: error && typeof error === "object" ? Object.keys(error) : [],
      errorDetails: safeFields(error),
      nestedError: safeFields(error?.error),
    });
    return res.status(500).json({
      error: "Unable to process payment webhook. Please retry delivery.",
    });
  }
});

module.exports = router;
