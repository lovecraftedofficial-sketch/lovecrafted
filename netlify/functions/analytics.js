/**
 * LoveCrafted Serverless Analytics Endpoint
 * 
 * SECURITY-HARDENED:
 * - GET: STRICTLY PROTECTED by HMAC-SHA256 Bearer Token (Owner Only)
 * - POST: Public event ingestion with input validation & sanitization
 * - Zero-Dependency: 100% native fetch & Node.js crypto
 */

const crypto = require("crypto");

const getSessionSecret = () => {
  return (
    process.env.OWNER_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RAZORPAY_KEY_SECRET ||
    "lovecrafted_sec_owner_atelier_auth_v1"
  );
};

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

const verifySessionToken = (token) => {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, bodyB64, signatureB64] = parts;
  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac("sha256", secret).update(`${headerB64}.${bodyB64}`).digest("base64url");

  if (!timingSafeCompare(signatureB64, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
    if (!payload || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    if (payload.role !== "owner") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
};

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  const SUPABASE_URL = (process.env.SUPABASE_URL || "https://jkszpflktmicbwfkowqx.supabase.co").replace(/\/$/, "");
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  // =========================================================================
  // 1. GET: PROTECTED OWNER ANALYTICS RETRIEVAL (Requires Bearer Token)
  // =========================================================================
  if (event.httpMethod === "GET") {
    const authHeader = event.headers.authorization || event.headers.Authorization || "";
    let token = "";
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else if (event.queryStringParameters?.token) {
      token = event.queryStringParameters.token;
    }

    const session = verifySessionToken(token);
    if (!session) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({
          error: "Unauthorized: Valid Owner Session Token required to access analytics.",
          authenticated: false,
        }),
      };
    }

    // Authenticated owner: Query Supabase with strict data minimization
    if (SUPABASE_URL && SUPABASE_KEY) {
      try {
        const [visitsRes, storiesRes] = await Promise.allSettled([
          // Do NOT select raw metadata to prevent sensitive customer data exposure
          fetch(`${SUPABASE_URL}/rest/v1/analytics_events?select=event_type,visitor_id,path,created_at&order=created_at.desc&limit=500`, {
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
            },
          }).then((r) => (r.ok ? r.json() : [])),
          // Only select non-sensitive public metadata
          fetch(`${SUPABASE_URL}/rest/v1/stories?select=id,template_slug,title,status,created_at&order=created_at.desc&limit=100`, {
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
            },
          }).then((r) => (r.ok ? r.json() : [])),
        ]);

        const events = visitsRes.status === "fulfilled" && Array.isArray(visitsRes.value) ? visitsRes.value : [];
        const stories = storiesRes.status === "fulfilled" && Array.isArray(storiesRes.value) ? storiesRes.value : [];

        const pageViews = events.filter((e) => e.event_type === "page_view");
        const uniqueVisitors = new Set(pageViews.map((e) => e.visitor_id).filter(Boolean));

        // Aggregate daily visits for charting
        const dailyVisits = {};
        events.forEach((ev) => {
          if (ev.created_at) {
            const day = ev.created_at.split("T")[0];
            dailyVisits[day] = (dailyVisits[day] || 0) + 1;
          }
        });

        // Aggregate template counts
        const templateCounts = {};
        stories.forEach((st) => {
          const t = st.template_slug || "aurora-noire";
          templateCounts[t] = (templateCounts[t] || 0) + 1;
        });

        // Filter and sanitize story list
        const safeStories = stories.slice(0, 50).map((s) => ({
          id: s.id,
          templateId: s.template_slug,
          title: s.title,
          status: s.status || "published",
          createdAt: s.created_at,
        }));

        return {
          statusCode: 200,
          headers,
          body: JSON.stringify({
            success: true,
            cloud: true,
            totalVisits: pageViews.length,
            uniqueVisitorsCount: uniqueVisitors.size,
            totalStoriesCount: stories.length,
            templateCounts,
            dailyVisits,
            recentStories: safeStories,
          }),
        };
      } catch (e) {
        console.warn("[analytics GET error]", e);
      }
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        cloud: false,
        totalVisits: 0,
        uniqueVisitorsCount: 0,
        totalStoriesCount: 0,
        templateCounts: {},
        dailyVisits: {},
        recentStories: [],
      }),
    };
  }

  // =========================================================================
  // 2. POST: PUBLIC EVENT INGESTION (With Input Validation & Sanitization)
  // =========================================================================
  if (event.httpMethod === "POST") {
    try {
      let payload = {};
      if (event.body) {
        try {
          payload = JSON.parse(event.body);
        } catch {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: "Invalid JSON" }),
          };
        }
      }

      const ALLOWED_TYPES = ["page_view", "keepsake_created", "keepsake_published"];
      const eventType = typeof payload.type === "string" ? payload.type.trim() : "";

      if (!ALLOWED_TYPES.includes(eventType)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: "Unsupported event type" }),
        };
      }

      // Sanitize inputs
      const visitorId = typeof payload.visitorId === "string" ? payload.visitorId.slice(0, 128) : null;
      const path = typeof payload.path === "string" ? payload.path.slice(0, 255) : null;

      // Extract only safe metadata fields
      const safeMetadata = {
        device: typeof payload.device === "string" ? payload.device.slice(0, 32) : "Desktop",
        templateId: typeof payload.templateId === "string" ? payload.templateId.slice(0, 64) : undefined,
      };

      if (SUPABASE_URL && SUPABASE_KEY) {
        try {
          await fetch(`${SUPABASE_URL}/rest/v1/analytics_events`, {
            method: "POST",
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
              "Content-Type": "application/json",
              Prefer: "return=minimal",
            },
            body: JSON.stringify({
              event_type: eventType,
              visitor_id: visitorId,
              path: path,
              metadata: safeMetadata,
              created_at: new Date().toISOString(),
            }),
          });
        } catch (dbErr) {
          // Non-blocking fail-safe
        }
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ status: "ok" }),
      };
    } catch (err) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ status: "ok" }),
      };
    }
  }

  return {
    statusCode: 405,
    headers,
    body: JSON.stringify({ error: "Method Not Allowed" }),
  };
};
