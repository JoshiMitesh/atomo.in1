const crypto = require("node:crypto");
const { spawn } = require("node:child_process");

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-south-1";
const SECRET_ID = process.env.ATOMO_SECRET_ID || "atomo/production";
const METADATA = "http://169.254.169.254";
const REQUIRED_KEYS = [
  "ADMIN_PASSWORD", "ADMIN_SESSION_SECRET", "ADMIN_USERNAME",
  "RAZORPAY_CURRENCY", "RAZORPAY_ENABLED", "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET", "RAZORPAY_MODE", "RAZORPAY_WEBHOOK_SECRET",
  "SMTP_FROM", "SMTP_HOST", "SMTP_PASS", "SMTP_PORT",
  "SMTP_SECURE", "SMTP_USER",
];

async function fetchText(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
  const body = await response.text();
  if (!response.ok) {
    let detail = "";
    try {
      const error = JSON.parse(body);
      detail = [error.__type, error.code, error.message, error.Message]
        .filter(Boolean).join(": ").replace(/https?:\\/\\/[^ ]+/g, "[redacted]").slice(0, 300);
    } catch {
      detail = body.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, 200);
    }
    throw new Error("Request failed (" + response.status + ")" + (detail ? ": " + detail : "."));
  }
  return body;
}

async function getInstanceCredentials() {
  const token = await fetchText(METADATA + "/latest/api/token", {
    method: "PUT",
    headers: { "X-aws-ec2-metadata-token-ttl-seconds": "60" },
  });
  const headers = { "X-aws-ec2-metadata-token": token };
  const role = (await fetchText(METADATA + "/latest/meta-data/iam/security-credentials/", { headers })).trim();
  if (!role || role.includes("/")) throw new Error("No valid EC2 IAM role is attached.");
  const raw = await fetchText(METADATA + "/latest/meta-data/iam/security-credentials/" + encodeURIComponent(role), { headers });
  const credentials = JSON.parse(raw);
  if (!credentials.AccessKeyId || !credentials.SecretAccessKey || !credentials.Token) {
    throw new Error("EC2 IAM role credentials are incomplete.");
  }
  return credentials;
}

function hmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value, "utf8").digest(encoding);
}

async function getSecretValue() {
  const credentials = await getInstanceCredentials();
  const host = "secretsmanager." + REGION + ".amazonaws.com";
  const target = "secretsmanager.GetSecretValue";
  const payload = JSON.stringify({ SecretId: SECRET_ID });
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash("sha256").update(payload).digest("hex");
  const canonicalHeaders =
    "content-type:application/x-amz-json-1.1\n" +
    "host:" + host + "\n" +
    "x-amz-date:" + amzDate + "\n" +
    "x-amz-security-token:" + credentials.Token + "\n" +
    "x-amz-target:" + target + "\n";
  const signedHeaders = "content-type;host;x-amz-date;x-amz-security-token;x-amz-target";
  const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = date + "/" + REGION + "/secretsmanager/aws4_request";
  const stringToSign = [
    "AWS4-HMAC-SHA256", amzDate, scope,
    crypto.createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const kDate = hmac("AWS4" + credentials.SecretAccessKey, date);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, "secretsmanager");
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign, "hex");
  const authorization = "AWS4-HMAC-SHA256 Credential=" + credentials.AccessKeyId + "/" +
    scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;

  const responseText = await fetchText("https://" + host + "/", {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-date": amzDate,
      "x-amz-security-token": credentials.Token,
      "x-amz-target": target,
      authorization,
    },
    body: payload,
  });
  const response = JSON.parse(responseText);
  if (!response.SecretString) throw new Error("Secrets Manager returned no SecretString.");
  const values = JSON.parse(response.SecretString);
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new Error("SecretString must be a JSON key/value object.");
  }
  const missing = REQUIRED_KEYS.filter(key => typeof values[key] !== "string" || values[key].length === 0);
  if (missing.length) throw new Error("Missing or empty secret keys: " + missing.join(", "));
  for (const key of REQUIRED_KEYS) process.env[key] = values[key];
}

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("This startup script requires NODE_ENV=production.");
  }
  await getSecretValue();
  console.log("[startup] Production credentials loaded from AWS Secrets Manager.");
  if (process.env.ATOMO_SECRETS_CHECK_ONLY === "1") {
    console.log("[startup] Secrets check passed; website was not started.");
    return;
  }

  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(), env: process.env, stdio: "inherit",
  });
  const forward = signal => {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  };
  process.on("SIGTERM", () => forward("SIGTERM"));
  process.on("SIGINT", () => forward("SIGINT"));
  child.on("error", error => {
    console.error("[startup] Could not start website:", error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    process.exitCode = signal ? 1 : (code ?? 1);
  });
}

main().catch(error => {
  console.error("[startup] Production secret loading failed:", error.message);
  process.exit(1);
});
