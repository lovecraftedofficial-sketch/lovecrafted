const crypto = require("crypto");

/**
 * In-memory rate-limiting store for brute-force protection
 * Maps client IP -> { count: number, firstAttempt: number, blockedUntil: number }
 */
const rateLimitStore = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const BLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Server-side secret for signing session tokens
const getSessionSecret = () => {
  return (
    process.env.OWNER_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RAZORPAY_KEY_SECRET ||
    "lovecrafted_sec_owner_atelier_auth_v1"
  );
};

// Configured Master PIN (Defaults to 7799 if not set in server environment)
const getMasterPin = () => {
  return (process.env.OWNER_MASTER_PIN || "7799").trim();
};

/**
 * Helper to safely extract client IP from Netlify / Express event headers
 */
const getClientIp = (event) => {
  const headers = event.headers || {};
  return (
    headers["client-ip"] ||
    headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    headers["x-real-ip"] ||
    "unknown-ip"
  );
};

/**
 * Constant-time string comparison to prevent timing attacks
 */
const timingSafeCompare = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to keep constant time
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Sign an HMAC-SHA256 session token
 */
const createSessionToken = (payload) => {
  const secret = getSessionSecret();
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const dataToSign = `${header}.${body}`;
  const signature = crypto.createHmac("sha256", secret).update(dataToSign).digest("base64url");
  return `${dataToSign}.${signature}`;
};

/**
 * Verify and decode an HMAC-SHA256 session token
 */
const verifySessionToken = (token) => {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, bodyB64, signatureB64] = parts;
  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac("sha256", secret).update(`${headerB64}.${bodyB64}`).digest("base64url");

  // Constant-time check on signature
  if (!timingSafeCompare(signatureB64, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
    if (!payload || !payload.exp || Date.now() > payload.exp) {
      return null; // Expired
    }
    if (payload.role !== "owner") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
};

exports.verifySessionToken = verifySessionToken;

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method Not Allowed" }),
    };
  }

  const clientIp = getClientIp(event);
  const now = Date.now();

  let body = {};
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid JSON request body" }),
    };
  }

  const action = body.action || "login";

  // 1. ACTION: VERIFY EXISTING TOKEN
  if (action === "verify") {
    const authHeader = event.headers.authorization || event.headers.Authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : body.token;

    const session = verifySessionToken(token);
    if (!session) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({
          authenticated: false,
          error: "Session token is invalid or has expired",
        }),
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        authenticated: true,
        expiresAt: session.exp,
        role: session.role,
      }),
    };
  }

  // 2. ACTION: LOGOUT
  if (action === "logout") {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, message: "Logged out successfully" }),
    };
  }

  // 3. ACTION: LOGIN (WITH RATE LIMITING)
  if (action === "login") {
    // Check rate limit for this IP
    const rateData = rateLimitStore.get(clientIp) || { count: 0, firstAttempt: now, blockedUntil: 0 };

    // Check if IP is currently blocked
    if (rateData.blockedUntil > now) {
      const waitSeconds = Math.ceil((rateData.blockedUntil - now) / 1000);
      return {
        statusCode: 429,
        headers,
        body: JSON.stringify({
          error: `Too many failed login attempts. Access temporarily locked for ${waitSeconds} seconds.`,
          retryAfter: waitSeconds,
        }),
      };
    }

    // Reset rate window if expired
    if (now - rateData.firstAttempt > WINDOW_MS) {
      rateData.count = 0;
      rateData.firstAttempt = now;
      rateData.blockedUntil = 0;
    }

    const inputPin = typeof body.pin === "string" ? body.pin.trim() : "";
    const masterPin = getMasterPin();

    if (!inputPin) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Owner PIN is required" }),
      };
    }

    const isValid = timingSafeCompare(inputPin, masterPin);

    if (!isValid) {
      rateData.count += 1;
      if (rateData.count >= MAX_ATTEMPTS) {
        rateData.blockedUntil = now + BLOCK_DURATION_MS;
        rateLimitStore.set(clientIp, rateData);
        return {
          statusCode: 429,
          headers,
          body: JSON.stringify({
            error: "Too many failed attempts. Security lock activated for 15 minutes.",
            retryAfter: BLOCK_DURATION_MS / 1000,
          }),
        };
      }

      rateLimitStore.set(clientIp, rateData);
      const attemptsRemaining = MAX_ATTEMPTS - rateData.count;
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({
          error: "Invalid Owner PIN",
          attemptsRemaining,
        }),
      };
    }

    // On successful login: reset rate limit for this IP
    rateLimitStore.delete(clientIp);

    // Issue 4-hour cryptographic session token
    const tokenExpiresAt = now + 4 * 60 * 60 * 1000;
    const sessionPayload = {
      role: "owner",
      iat: now,
      exp: tokenExpiresAt,
      jti: crypto.randomBytes(16).toString("hex"),
    };

    const token = createSessionToken(sessionPayload);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        authenticated: true,
        token,
        expiresAt: tokenExpiresAt,
        message: "Owner access granted",
      }),
    };
  }

  return {
    statusCode: 400,
    headers,
    body: JSON.stringify({ error: "Unsupported action" }),
  };
};
