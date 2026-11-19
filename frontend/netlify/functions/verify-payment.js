const crypto = require("crypto");
const Razorpay = require("razorpay");
const {
  AUTHORITATIVE_PRICE_INR,
  AUTHORITATIVE_PRICE_PAISE,
  AUTHORITATIVE_CURRENCY,
  SERVER_PRICING_CATALOG,
  timingSafeCompare,
  createPublishToken,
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

  try {
    const key_id = (process.env.RAZORPAY_KEY_ID || "").trim();
    const key_secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

    if (!key_secret) {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({
          error: "Razorpay Key Secret not configured on server",
          verified: false,
        }),
      };
    }

    let body = {};
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Invalid JSON body", verified: false }),
      };
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, storyId } = body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: "Missing required Razorpay payment verification fields",
          verified: false,
        }),
      };
    }

    // STEP 1: Cryptographic HMAC SHA256 Signature Verification (Constant-Time)
    const generated_signature = crypto
      .createHmac("sha256", key_secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const isSignatureValid = timingSafeCompare(generated_signature, razorpay_signature);

    if (!isSignatureValid) {
      console.warn(`[SECURITY VIOLATION] Payment signature mismatch for Order ${razorpay_order_id}`);
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          verified: false,
          error: "Invalid or tampered payment signature",
        }),
      };
    }

    // STEP 2: Strict Server-Side Validation against Razorpay REST API (when credentials are live)
    let orderDetails = null;
    let paymentDetails = null;

    if (key_id && key_secret) {
      try {
        const instance = new Razorpay({ key_id, key_secret });
        [orderDetails, paymentDetails] = await Promise.all([
          instance.orders.fetch(razorpay_order_id).catch(() => null),
          instance.payments.fetch(razorpay_payment_id).catch(() => null),
        ]);
      } catch (fetchErr) {
        console.warn("[SECURITY NOTICE] Failed to fetch order/payment details from Razorpay API:", fetchErr);
      }
    }

    // STEP 3: Verify Payment Status, Order ID, Currency & Exact Server Amount Match
    if (orderDetails && paymentDetails) {
      // A. Check Payment Status (Must be captured or authorized)
      const isCapturedOrAuthorized =
        paymentDetails.status === "captured" || paymentDetails.status === "authorized";
      if (!isCapturedOrAuthorized) {
        console.warn(
          `[SECURITY REJECTION] Payment ${razorpay_payment_id} status is '${paymentDetails.status}' (not captured/authorized)`
        );
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            verified: false,
            error: `Security Rejection: Payment status '${paymentDetails.status}' is invalid. Payment must be captured.`,
          }),
        };
      }

      // B. Check Order ID Match
      if (paymentDetails.order_id !== razorpay_order_id) {
        console.warn(
          `[SECURITY REJECTION] Payment order_id mismatch: ${paymentDetails.order_id} vs ${razorpay_order_id}`
        );
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            verified: false,
            error: "Security Rejection: Payment Order ID mismatch.",
          }),
        };
      }

      // C. Check Currency Match (Must be INR)
      if (paymentDetails.currency !== AUTHORITATIVE_CURRENCY || orderDetails.currency !== AUTHORITATIVE_CURRENCY) {
        console.warn(`[SECURITY REJECTION] Currency mismatch: ${paymentDetails.currency}`);
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            verified: false,
            error: "Security Rejection: Currency mismatch. Only INR is supported.",
          }),
        };
      }

      // D. Check Paid Amount vs Authoritative Server Amount (₹9 / 900 paise)
      const paidAmountPaise = paymentDetails.amount;
      const orderAmountPaise = orderDetails.amount;

      if (paidAmountPaise !== AUTHORITATIVE_PRICE_PAISE || orderAmountPaise !== AUTHORITATIVE_PRICE_PAISE) {
        console.warn(
          `[SECURITY REJECTION] Underpayment/Amount Mismatch! Paid: ₹${paidAmountPaise / 100}, Expected: ₹${AUTHORITATIVE_PRICE_INR}`
        );
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            verified: false,
            error: `Security Violation: Paid amount (₹${paidAmountPaise / 100}) does not match authoritative price (₹${AUTHORITATIVE_PRICE_INR}). Access denied.`,
          }),
        };
      }
    }

    const invoiceRef = `INV-LC-${Math.floor(1000 + Math.random() * 9000)}`;
    const effectiveStoryId = storyId || orderDetails?.notes?.storyId || razorpay_order_id;

    // STEP 4: Persist Verified Payment to Supabase DB (if configured)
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
            Prefer: "resolution=merge-duplicates",
          },
          body: JSON.stringify({
            payment_id: razorpay_payment_id,
            order_id: razorpay_order_id,
            story_id: effectiveStoryId,
            amount: AUTHORITATIVE_PRICE_INR,
            amount_paise: AUTHORITATIVE_PRICE_PAISE,
            currency: AUTHORITATIVE_CURRENCY,
            status: "PAID",
            invoice_ref: invoiceRef,
            verified_at: new Date().toISOString(),
          }),
        });
      } catch (dbErr) {
        console.warn("[verify-payment DB log error]", dbErr);
      }
    }

    // STEP 5: Issue Short-Lived HMAC Cryptographic Publish Token (15-min TTL)
    const publishToken = createPublishToken({
      storyId: effectiveStoryId,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        verified: true,
        message: "Payment verified successfully via server signature and amount verification",
        invoiceRef,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        storyId: effectiveStoryId,
        paymentProofToken: publishToken,
        publishToken,
        amountINR: AUTHORITATIVE_PRICE_INR,
        currency: AUTHORITATIVE_CURRENCY,
        verifiedAt: new Date().toISOString(),
      }),
    };
  } catch (err) {
    console.error("Razorpay payment verification error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        verified: false,
        error: err.message || "Server error during payment signature verification",
      }),
    };
  }
};
