const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const { spawn } = require("node:child_process");

const SECRET_ID = process.env.ATOMO_SECRET_ID || "atomo/production";
const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-south-1";

const REQUIRED_KEYS = [
  "ADMIN_PASSWORD",
  "ADMIN_SESSION_SECRET",
  "ADMIN_USERNAME",
  "RAZORPAY_CURRENCY",
  "RAZORPAY_ENABLED",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_MODE",
  "RAZORPAY_WEBHOOK_SECRET",
  "SMTP_FROM",
  "SMTP_HOST",
  "SMTP_PASS",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
];

async function loadProductionSecrets() {
  const client = new SecretsManagerClient({ region: REGION });
  try {
    const response = await client.send(
      new GetSecretValueCommand({ SecretId: SECRET_ID }),
    );

    if (!response.SecretString) {
      throw new Error("Secret has no SecretString value.");
    }

    let values;
    try {
      values = JSON.parse(response.SecretString);
    } catch {
      throw new Error("SecretString must contain a JSON object of key/value pairs.");
    }

    if (!values || typeof values !== "object" || Array.isArray(values)) {
      throw new Error("SecretString must contain a JSON object.");
    }

    const missing = REQUIRED_KEYS.filter(
      (key) => typeof values[key] !== "string" || values[key].length === 0,
    );
    if (missing.length) {
      throw new Error("Required secret keys are missing or empty: " + missing.join(", "));
    }

    // Populate before server.js loads .env; the existing loader will not override these.
    for (const key of REQUIRED_KEYS) {
      process.env[key] = values[key];
    }
  } finally {
    client.destroy();
  }
}

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Production secret loader must run with NODE_ENV=production.");
  }

  await loadProductionSecrets();
  console.log("[startup] Production credentials loaded from AWS Secrets Manager.");

  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
  });

  const forwardSignal = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGTERM", () => forwardSignal("SIGTERM"));
  process.on("SIGINT", () => forwardSignal("SIGINT"));

  child.on("error", (error) => {
    console.error("[startup] Could not start website process:", error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    if (signal) {
      console.log("[startup] Website process exited after", signal);
      process.exitCode = 1;
    } else {
      process.exitCode = code ?? 1;
    }
  });
}

main().catch((error) => {
  console.error("[startup] Unable to load production credentials:", error.message);
  process.exit(1);
});
