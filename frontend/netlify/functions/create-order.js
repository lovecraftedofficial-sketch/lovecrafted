const Razorpay = require("razorpay");
const {
  AUTHORITATIVE_PRICE_INR,
  AUTHORITATIVE_PRICE_PAISE,
  AUTHORITATIVE_CURRENCY,
  SERVER_PRICING_CATALOG,
} = require("./lib/security");

exports.handler = async (event, context) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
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

  const key_id = (process.env.RAZORPAY_KEY_ID || "").trim();
  const key_secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

  if (!key_id || !key_secret) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "Razorpay credentials unconfigured on server. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
      }),
    };
  }

  try {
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

    const templateSlug = body.templateSlug || "aurora-noire";
    const templateName = String(body.templateName || "LoveCrafted Keepsake").slice(0, 100);
    const customerName = String(body.customerName || "Customer").slice(0, 100);
    const storyId = String(body.storyId || body.slug || `story_${Date.now()}`).slice(0, 64);

    // SECURITY ENFORCEMENT: Price is 100% server-controlled.
    // Client cannot override, tamper, discount, or set amount to 0.
    const serverPriceINR = SERVER_PRICING_CATALOG[templateSlug] || AUTHORITATIVE_PRICE_INR;
    const serverAmountPaise = AUTHORITATIVE_PRICE_PAISE; // 900 paise = ₹9.00
    const currency = AUTHORITATIVE_CURRENCY; // INR

    const instance = new Razorpay({ key_id, key_secret });

    const orderOptions = {
      amount: serverAmountPaise,
      currency,
      receipt: `rcpt_${storyId.slice(0, 30)}_${Date.now()}`,
      notes: {
        storyId,
        templateSlug,
        serverPriceINR: String(serverPriceINR),
        serverAmountPaise: String(serverAmountPaise),
        templateName,
        customerName,
        studio: "LoveCrafted",
      },
    };

    const order = await instance.orders.create(orderOptions);

    // Persist pending order to Supabase payments table if configured
    const SUPABASE_URL = (process.env.SUPABASE_URL || "https://jkszpflktmicbwfkowqx.supabase.co").replace(/\/$/, "");
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

    if (SUPABASE_URL && SUPABASE_KEY) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
          method: "POST",
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify({
            id: order.id,
            order_id: order.id,
            story_id: storyId,
            template_slug: templateSlug,
            amount_paise: serverAmountPaise,
            currency,
            status: "CREATED",
            customer_name: customerName,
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
      body: JSON.stringify({
        success: true,
        orderId: order.id,
        amount: serverAmountPaise, // 900 paise
        amountINR: serverPriceINR, // ₹9
        currency,
        keyId: key_id,
        storyId,
      }),
    };
  } catch (err) {
    console.error("[Razorpay Order Creation Error]:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: err.message || "Failed to create Razorpay Order",
      }),
    };
  }
};
