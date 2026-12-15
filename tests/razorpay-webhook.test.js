import { describe, expect, it } from "vitest";
import crypto from "node:crypto";

const {
  isValidWebhookSignature,
} = require("../lib/payments/razorpay");

const secret = "test_webhook_secret_only";
const rawBody = Buffer.from(
  JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_TEST123" } } },
  })
);

function createSignature(body, key = secret) {
  return crypto
    .createHmac("sha256", key)
    .update(body)
    .digest("hex");
}

describe("Razorpay webhook signature verification", () => {
  it("accepts a valid signature for the exact raw request body", () => {
    const signature = createSignature(rawBody);

    expect(isValidWebhookSignature({
      rawBody,
      signature,
      secret,
    })).toBe(true);
  });

  it("rejects a modified request body", () => {
    const signature = createSignature(rawBody);
    const modifiedBody = Buffer.from(rawBody.toString() + " ");

    expect(isValidWebhookSignature({
      rawBody: modifiedBody,
      signature,
      secret,
    })).toBe(false);
  });

  it("rejects a signature generated with another secret", () => {
    const signature = createSignature(rawBody, "another_secret");

    expect(isValidWebhookSignature({
      rawBody,
      signature,
      secret,
    })).toBe(false);
  });

  it("rejects malformed signatures", () => {
    expect(isValidWebhookSignature({
      rawBody,
      signature: "invalid",
      secret,
    })).toBe(false);
  });

  it("rejects missing or non-buffer request bodies", () => {
    expect(isValidWebhookSignature({
      rawBody: rawBody.toString(),
      signature: createSignature(rawBody),
      secret,
    })).toBe(false);
  });
});
