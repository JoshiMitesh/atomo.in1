import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const secret = "local_http_test_webhook_secret";
const envNames = [
  "RAZORPAY_WEBHOOK_SECRET",
  "RAZORPAY_ENABLED",
  "PREBOOKING_DB_PATH",
];

const previousEnv = Object.fromEntries(
  envNames.map((name) => [name, process.env[name]])
);

const tempRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), "atomo-webhook-http-")
);

process.env.RAZORPAY_WEBHOOK_SECRET = secret;
process.env.RAZORPAY_ENABLED = "true";
process.env.PREBOOKING_DB_PATH = path.join(
  tempRoot,
  "prebookings.sqlite"
);

const mockOrdersFetch = vi.fn();
const mockOrdersCreate = vi.fn();
const mockPaymentsFetch = vi.fn();

const razorpayModule = require("../lib/payments/razorpay");
const originalGetRazorpayClient = razorpayModule.getRazorpayClient;

razorpayModule.getRazorpayClient = vi.fn(() => ({
  client: {
    orders: { fetch: mockOrdersFetch, create: mockOrdersCreate },
    payments: { fetch: mockPaymentsFetch },
  },
  config: { currency: "USD", keyId: "rzp_test_http" },
}));

const app = require("../server");
const {
  createPendingBooking,
  getBookingByReference,
} = require("../lib/payments/booking-store");

let server;
let baseUrl;

function sign(body) {
  return crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("hex");
}

async function sendJson(url, payload, idempotencyKey) {
  return fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
}

async function sendWebhook(
  body,
  signature,
  eventId = "evt_HTTP_TEST_001"
) {
  return fetch(`${baseUrl}/api/razorpay/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-razorpay-signature": signature,
      "x-razorpay-event-id": eventId,
    },
    body,
  });
}

function createBooking(orderId) {
  return createPendingBooking({
    orderId,
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "HTTP Test Customer",
    customerEmail: "http-test@example.invalid",
    customerPhone: "9999999999",
  });
}

function makeOrder(orderId) {
  return {
    id: orderId,
    amount: 9900,
    currency: "USD",
    status: "paid",
    notes: {
      purpose: "atomo_prebooking",
      product_slug: "electron",
      product_name: "Electron",
      quantity: "1",
      advance_per_unit: "9900",
    },
  };
}

function makePayment(orderId, paymentId) {
  return {
    id: paymentId,
    order_id: orderId,
    amount: 9900,
    currency: "USD",
    status: "captured",
  };
}

function makeEvent(eventType, orderId, paymentId) {
  const payload = {
    payment: {
      entity: {
        id: paymentId,
        order_id: orderId,
      },
    },
  };

  if (eventType === "order.paid") {
    payload.order = {
      entity: {
        id: orderId,
        amount: 9900,
        amount_paid: 9900,
        amount_due: 0,
        currency: "USD",
        status: "paid",
      },
    };
  }

  return Buffer.from(JSON.stringify({
    entity: "event",
    event: eventType,
    contains: eventType === "order.paid" ? ["payment", "order"] : ["payment"],
    payload,
  }));
}

function setRazorpayRecords(order, payment) {
  mockOrdersFetch.mockReset().mockResolvedValue(order);
  mockPaymentsFetch.mockReset().mockResolvedValue(payment);
}

describe("Razorpay webhook HTTP endpoint", () => {
  beforeAll(async () => {
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
      instance.once("error", reject);
    });

    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }

    razorpayModule.getRazorpayClient = originalGetRazorpayClient;

    for (const name of envNames) {
      if (previousEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previousEnv[name];
      }
    }

    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("rejects webhook payloads larger than the dedicated 1 MB limit", async () => {
    const oversizedBody = Buffer.from(JSON.stringify({
      event: "payment.failed",
      padding: "x".repeat(1024 * 1024),
    }));

    const response = await sendWebhook(oversizedBody, "0".repeat(64));
    expect(response.status).toBe(413);
  });

  it("reuses one Razorpay order for a repeated checkout idempotency key", async () => {
    const idempotencyKey = "checkout_http_idempotency_001";
    const payload = {
      product_slug: "electron",
      quantity: 1,
      coupon_code: "CES27",
      customer: {
        name: "HTTP Checkout Customer",
        email: "checkout@example.invalid",
        contact: "+919999999999",
        billing_address: "12 Test Street, Ahmedabad, Gujarat, India",
        shipping_address: "12 Test Street, Ahmedabad, Gujarat, India",
      },
    };
    const order = {
      id: "order_HTTP_IDEMPOTENT001",
      amount: 9900,
      currency: "USD",
    };
    mockOrdersCreate.mockReset().mockResolvedValue(order);

    const firstResponse = await sendJson("/api/create-order", payload, idempotencyKey);
    const firstResult = await firstResponse.json();
    const replayResponse = await sendJson("/api/create-order", payload, idempotencyKey);
    const replayResult = await replayResponse.json();

    expect(firstResponse.status).toBe(201);
    expect(replayResponse.status).toBe(200);
    expect(replayResult).toMatchObject({
      order_id: firstResult.order_id,
      booking_reference: firstResult.booking_reference,
      idempotent_replay: true,
    });
    expect(mockOrdersCreate).toHaveBeenCalledTimes(1);

    const conflictingResponse = await sendJson(
      "/api/create-order",
      { ...payload, quantity: 2 },
      idempotencyKey,
    );
    expect(conflictingResponse.status).toBe(409);
    expect(mockOrdersCreate).toHaveBeenCalledTimes(1);
  });

  it("accepts a correctly signed raw HTTP request for an unrelated event", async () => {
    const body = Buffer.from(JSON.stringify({
      event: "payment.failed",
      payload: {},
    }));

    const response = await sendWebhook(body, sign(body));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toEqual({ received: true, ignored: true });
  });

  it("rejects a modified body with the original signature", async () => {
    const originalBody = Buffer.from(JSON.stringify({
      event: "payment.failed",
      payload: {},
    }));

    const modifiedBody = Buffer.from(originalBody.toString() + " ");

    const response = await sendWebhook(
      modifiedBody,
      sign(originalBody),
      "evt_HTTP_TEST_002",
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Invalid webhook signature.",
    });
  });

  it("rejects a missing event ID even with a valid signature", async () => {
    const body = Buffer.from(JSON.stringify({
      event: "payment.failed",
      payload: {},
    }));

    const response = await sendWebhook(body, sign(body), "");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Invalid webhook event ID.",
    });
  });

  it("processes a captured payment and safely acknowledges a duplicate delivery", async () => {
    const orderId = "order_HTTPCAPTURE001";
    const paymentId = "pay_HTTPCAPTURE001";
    const eventId = "evt_HTTP_CAPTURE_001";
    const booking = createBooking(orderId);

    setRazorpayRecords(
      makeOrder(orderId),
      makePayment(orderId, paymentId),
    );

    const body = makeEvent("payment.captured", orderId, paymentId);

    const firstResponse = await sendWebhook(body, sign(body), eventId);
    const firstResult = await firstResponse.json();

    expect(firstResponse.status).toBe(200);
    expect(firstResult).toMatchObject({
      received: true,
      duplicate: false,
      booking_reference: booking.bookingReference,
      payment_status: "captured",
    });

    const storedBooking = getBookingByReference(booking.bookingReference);
    expect(storedBooking.paymentStatus).toBe("captured");

    const duplicateResponse = await sendWebhook(body, sign(body), eventId);
    const duplicateResult = await duplicateResponse.json();

    expect(duplicateResponse.status).toBe(200);
    expect(duplicateResult.duplicate).toBe(true);
  });

  it("processes an order.paid event for a matching captured payment", async () => {
    const orderId = "order_HTTPPAID001";
    const paymentId = "pay_HTTPPAID001";
    const booking = createBooking(orderId);

    setRazorpayRecords(
      makeOrder(orderId),
      makePayment(orderId, paymentId),
    );

    const body = makeEvent("order.paid", orderId, paymentId);
    const response = await sendWebhook(
      body,
      sign(body),
      "evt_HTTP_ORDER_PAID_001",
    );
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      received: true,
      duplicate: false,
      booking_reference: booking.bookingReference,
      payment_status: "captured",
    });
  });

  it("rejects a payment associated with a different order", async () => {
    const orderId = "order_HTTPMISMATCH001";
    const paymentId = "pay_HTTPMISMATCH001";

    createBooking(orderId);

    setRazorpayRecords(
      makeOrder(orderId),
      makePayment("order_HTTPOTHER001", paymentId),
    );

    const body = makeEvent("payment.captured", orderId, paymentId);
    const response = await sendWebhook(
      body,
      sign(body),
      "evt_HTTP_MISMATCH_001",
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Payment does not match the pre-booking order.",
    });
  });

  it("asks Razorpay to retry when no matching saved booking exists", async () => {
    const orderId = "order_HTTPNOBOOKING001";
    const paymentId = "pay_HTTPNOBOOKING001";

    setRazorpayRecords(
      makeOrder(orderId),
      makePayment(orderId, paymentId),
    );

    const body = makeEvent("payment.captured", orderId, paymentId);
    const response = await sendWebhook(
      body,
      sign(body),
      "evt_HTTP_NO_BOOKING_001",
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Matching booking is not available yet.",
    });
  });
});
