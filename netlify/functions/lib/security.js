/**
 * LoveCrafted Serverless Core Security & Cryptography Module
 * Zero-dependency: 100% native Node.js crypto
 */

const crypto = require("crypto");

// 1. Authoritative Pricing Constants
const AUTHORITATIVE_PRICE_INR = 9;
const AUTHORITATIVE_PRICE_PAISE = 900;
const AUTHORITATIVE_CURRENCY = "INR";

const SERVER_PRICING_CATALOG = {
  "celebration-of-you": 9,
  "whispers-of-love": 9,
  "aurora-noire": 9,
  "sunset-love": 9,
  "aurora-sample": 9,
  "until-forever": 9,
  "come-here-baby": 9,
  "a-little-corner": 9,
  "midnight-love": 9,
  "royal-love": 9,
  "soft-memories": 9,
};

// 2. Secret Resolver with Safe Production Failure
const getSessionSecret = () => {
  const isProd = process.env.NODE_ENV === "production" || process.env.NETLIFY === "true";
  const secret = (
    process.env.OWNER_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RAZORPAY_KEY_SECRET ||
    ""
  ).trim();

  if (!secret) {
    if (isProd) {
      throw new Error("CRITICAL SECURITY ERROR: No session signing secret configured in server environment.");
    }
    return "dev_ephemeral_signing_secret_9941";
  }
  return secret;
};

// 3. Constant-time string comparison
const timingSafeCompare = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

// 4. Owner Session Token Signing & Verification (4 Hours)
const createOwnerSessionToken = (payload) => {
  const secret = getSessionSecret();
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const dataToSign = `${header}.${body}`;
  const signature = crypto.createHmac("sha256", secret).update(dataToSign).digest("base64url");
  return `${dataToSign}.${signature}`;
};

const verifyOwnerSessionToken = (token) => {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, bodyB64, signatureB64] = parts;
  try {
    const secret = getSessionSecret();
    const expectedSig = crypto.createHmac("sha256", secret).update(`${headerB64}.${bodyB64}`).digest("base64url");
    if (!timingSafeCompare(signatureB64, expectedSig)) return null;

    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
    if (!payload || !payload.exp || Date.now() > payload.exp) return null;
    if (payload.role !== "owner") return null;
    return payload;
  } catch {
    return null;
  }
};

// 5. Short-Lived Publish Authorization Token (15 Minutes)
// Issued exclusively by verify-payment or razorpay-webhook upon successful payment
const createPublishToken = ({ storyId, orderId, paymentId }) => {
  const secret = getSessionSecret();
  const now = Date.now();
  const payload = {
    purpose: "publish_keepsake",
    storyId,
    orderId,
    paymentId,
    iat: now,
    exp: now + 15 * 60 * 1000, // 15 minutes window to publish
    nonce: crypto.randomBytes(12).toString("hex"),
  };

  const bodyB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(`pub.${bodyB64}`).digest("base64url");
  return `pub.${bodyB64}.${signature}`;
};

const verifyPublishToken = (token, expectedStoryId) => {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "pub") return null;

  const [, bodyB64, signatureB64] = parts;
  try {
    const secret = getSessionSecret();
    const expectedSig = crypto.createHmac("sha256", secret).update(`pub.${bodyB64}`).digest("base64url");
    if (!timingSafeCompare(signatureB64, expectedSig)) return null;

    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
    if (!payload || !payload.exp || Date.now() > payload.exp) return null;
    if (payload.purpose !== "publish_keepsake") return null;
    if (expectedStoryId && payload.storyId && payload.storyId !== expectedStoryId) return null;
    return payload;
  } catch {
    return null;
  }
};

module.exports = {
  AUTHORITATIVE_PRICE_INR,
  AUTHORITATIVE_PRICE_PAISE,
  AUTHORITATIVE_CURRENCY,
  SERVER_PRICING_CATALOG,
  getSessionSecret,
  timingSafeCompare,
  createOwnerSessionToken,
  verifyOwnerSessionToken,
  createPublishToken,
  verifyPublishToken,
};
