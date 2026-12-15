const crypto = require("crypto");

function createBookingAccessToken(reference, secret) {
  if (!reference || typeof secret !== "string" || !secret) {
    throw new Error("Booking access configuration is missing.");
  }

  return crypto
    .createHmac("sha256", secret)
    .update("atomo-prebooking:" + reference)
    .digest("hex");
}

function isValidBookingAccessToken(reference, token, secret) {
  if (
    typeof reference !== "string" ||
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/i.test(token) ||
    typeof secret !== "string" ||
    !secret
  ) {
    return false;
  }

  const expected = Buffer.from(
    createBookingAccessToken(reference, secret),
    "hex"
  );
  const received = Buffer.from(token, "hex");

  return received.length === expected.length &&
    crypto.timingSafeEqual(expected, received);
}

module.exports = {
  createBookingAccessToken,
  isValidBookingAccessToken,
};
