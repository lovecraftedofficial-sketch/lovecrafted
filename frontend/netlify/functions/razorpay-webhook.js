const crypto = require("crypto");
const { timingSafeCompare, AUTHORITATIVE_PRICE_INR } = require("./lib/security");

// In-memory fallback idempotency cache
const processedEventIds = new Set();

exports.handler = async (event, context) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-Razorpay-Signature",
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

  try {
    const webhookSecret = (
      process.env.RAZORPAY_WEBHOOK_SECRET ||
      process.env.RAZORPAY_KEY_SECRET ||
      ""
    ).trim();

    if (!webhookSecret) {
      console.error("[RAZORPAY_WEBHOOK_ERROR] RAZORPAY_WEBHOOK_SECRET is not configured.");
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: "Webhook secret unconfigured on server" }),
      };
    }

    const razorpaySignature =
      event.headers["x-razorpay-signature"] || event.headers["X-Razorpay-Signature"];

    if (!razorpaySignature) {
      console.warn("[RAZORPAY_WEBHOOK_WARN] Missing X-Razorpay-Signature header.");
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Missing webhook signature header" }),
      };
    }

    // Verify HMAC-SHA256 signature with constant-time comparison
    const rawBody = event.body || "";
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    if (!timingSafeCompare(expectedSignature, razorpaySignature)) {
      console.warn("[RAZORPAY_WEBHOOK_WARN] Webhook signature verification failed.");
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Invalid webhook signature" }),
      };
    }

    let payload = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Invalid JSON webhook payload" }),
      };
    }

    const eventType = payload.event;
    const eventId = payload.event_id || `${eventType}_${Date.now()}`;

    // STEP 1: Idempotency Check (In-Memory + Supabase DB)
    if (processedEventIds.has(eventId)) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ status: "ok", message: "Duplicate event ignored", eventId }),
      };
    }

    const SUPABASE_URL = (process.env.SUPABASE_URL || "https://jkszpflktmicbwfkowqx.supabase.co").replace(/\/$/, "");
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

    if (SUPABASE_URL && SUPABASE_KEY) {
      try {
        const idempRes = await fetch(
          `${SUPABASE_URL}/rest/v1/processed_webhook_events?event_id=eq.${encodeURIComponent(eventId)}&select=event_id&limit=1`,
          {
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
            },
          }
        );
        if (idempRes.ok) {
          const rows = await idempRes.json();
          if (Array.isArray(rows) && rows.length > 0) {
            processedEventIds.add(eventId);
            return {
              statusCode: 200,
              headers,
              body: JSON.stringify({ status: "ok", message: "Duplicate event ignored via database", eventId }),
            };
          }
        }
      } catch (dbErr) {
        // Fallback to in-memory check
      }
    }

    processedEventIds.add(eventId);
    if (processedEventIds.size > 1000) {
      const iterator = processedEventIds.values();
      processedEventIds.delete(iterator.next().value);
    }

    // Record processed event to Supabase
    if (SUPABASE_URL && SUPABASE_KEY) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/processed_webhook_events`, {
          method: "POST",
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates",
          },
          body: JSON.stringify({
            event_id: eventId,
            event_type: eventType,
            processed_at: new Date().toISOString(),
          }),
        });
      } catch (e) {
        // Non-blocking
      }
    }

    // STEP 2: Process Webhook Events
    switch (eventType) {
      case "payment.captured": {
        const payment = payload.payload?.payment?.entity || {};
        const orderId = payment.order_id;
        const paymentId = payment.id;
        const notes = payment.notes || {};
        const storyId = notes.storyId;

        console.log(`[RAZORPAY_WEBHOOK] Payment Captured: ${paymentId} for Order ${orderId}`);

        if (SUPABASE_URL && SUPABASE_KEY) {
          try {
            // Update/Upsert payment status to PAID
            await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
              method: "POST",
              headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${SUPABASE_KEY}`,
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates",
              },
              body: JSON.stringify({
                payment_id: paymentId,
                order_id: orderId,
                story_id: storyId || orderId,
                amount: AUTHORITATIVE_PRICE_INR,
                amount_paise: payment.amount || 900,
                currency: "INR",
                status: "PAID",
                customer_email: payment.email || null,
                customer_phone: payment.contact || null,
                verified_at: new Date().toISOString(),
              }),
            });

            // If storyId present, activate story status to published
            if (storyId) {
              await fetch(
                `${SUPABASE_URL}/rest/v1/stories?id=eq.${encodeURIComponent(storyId)}`,
                {
                  method: "PATCH",
                  headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${SUPABASE_KEY}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    status: "published",
                    payment_id: paymentId,
                    updated_at: new Date().toISOString(),
                  }),
                }
              );
            }
          } catch (dbErr) {
            console.warn("[RAZORPAY_WEBHOOK_DB_ERROR]", dbErr);
          }
        }
        break;
      }

      case "payment.failed": {
        const payment = payload.payload?.payment?.entity || {};
        const orderId = payment.order_id;
        const paymentId = payment.id;

        console.warn(`[RAZORPAY_WEBHOOK] Payment Failed: ${paymentId} for Order ${orderId}`);

        if (SUPABASE_URL && SUPABASE_KEY && paymentId) {
          try {
            await fetch(
              `${SUPABASE_URL}/rest/v1/payments?payment_id=eq.${encodeURIComponent(paymentId)}`,
              {
                method: "PATCH",
                headers: {
                  apikey: SUPABASE_KEY,
                  Authorization: `Bearer ${SUPABASE_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  status: "FAILED",
                  error_description: payment.error_description || null,
                  updated_at: new Date().toISOString(),
                }),
              }
            );
          } catch (dbErr) {}
        }
        break;
      }

      case "refund.processed": {
        const refund = payload.payload?.refund?.entity || {};
        const paymentId = refund.payment_id;

        console.log(`[RAZORPAY_WEBHOOK] Refund Processed: ${refund.id} on Payment ${paymentId}`);

        if (SUPABASE_URL && SUPABASE_KEY && paymentId) {
          try {
            await fetch(
              `${SUPABASE_URL}/rest/v1/payments?payment_id=eq.${encodeURIComponent(paymentId)}`,
              {
                method: "PATCH",
                headers: {
                  apikey: SUPABASE_KEY,
                  Authorization: `Bearer ${SUPABASE_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  status: "REFUNDED",
                  refund_id: refund.id,
                  updated_at: new Date().toISOString(),
                }),
              }
            );
          } catch (dbErr) {}
        }
        break;
      }

      default:
        console.log(`[RAZORPAY_WEBHOOK] Unhandled event type: ${eventType}`);
        break;
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        status: "ok",
        received: true,
        event: eventType,
        eventId,
      }),
    };
  } catch (err) {
    console.error("[RAZORPAY_WEBHOOK_ERROR] Exception in webhook handler:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || "Server error processing webhook" }),
    };
  }
};
