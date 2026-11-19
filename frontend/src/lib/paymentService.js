/**
 * paymentService.js
 * -----------------
 * Official Razorpay Payment Integration for LoveCrafted Keepsakes.
 * 
 * SECURITY-HARDENED:
 * - Order creation strictly enforced on the server
 * - Server determines authoritative ₹9 (900 paise) price
 * - Server verification mandatory; zero client-side verification bypass
 * - Generates cryptographically signed payment proof token required to publish
 */

export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existing) {
      existing.onload = () => resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function openRazorpayCheckout({
  currency = "INR",
  templateSlug = "aurora-noire",
  templateName = "LoveCrafted Keepsake",
  customerName = "Romantic Creator",
  customerEmail = "creator@lovecrafted.com",
  customerPhone = "",
  storyId = null,
  onSuccess,
  onFailure,
  onDismiss,
}) {
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded || typeof window === "undefined" || !window.Razorpay) {
    if (onFailure) {
      onFailure("Razorpay Checkout SDK failed to load. Please check your internet connection.");
    }
    return;
  }

  // STEP 1: CREATE AUTHORITATIVE SERVER ORDER
  // The server calculates and enforces the exact ₹9 (900 paise) price
  let orderData = null;
  const endpoints = ["/.netlify/functions/create-order", "/api/create-order"];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateSlug,
          templateName,
          customerName,
          customerEmail,
          storyId,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data && data.orderId) {
          orderData = data;
          break;
        }
      }
    } catch {}
  }

  if (!orderData || !orderData.orderId) {
    if (onFailure) {
      onFailure("Unable to initialize secure payment order with server. Please try again.");
    }
    return;
  }

  const razorpayKey =
    orderData.keyId ||
    process.env.REACT_APP_RAZORPAY_KEY_ID ||
    window.REACT_APP_RAZORPAY_KEY_ID ||
    "rzp_test_51Gg7Qk2eF9kLQ";

  // STEP 2: LAUNCH OFFICIAL RAZORPAY POPUP
  const options = {
    key: razorpayKey,
    amount: orderData.amount, // Exactly 900 paise as enforced by server
    currency: orderData.currency || currency,
    name: "LoveCrafted Atelier",
    description: `Unlock ${templateName} Edition (₹9)`,
    image: "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=200&q=80",
    order_id: orderData.orderId,
    prefill: {
      name: customerName,
      email: customerEmail,
      contact: customerPhone,
    },
    theme: {
      color: "#d48b95",
      backdrop_color: "rgba(10, 5, 7, 0.85)",
    },
    modal: {
      confirm_close: true,
      ondismiss: function () {
        if (onDismiss) onDismiss();
      },
    },
    // STEP 3: SERVER-SIDE CRYPTOGRAPHIC SIGNATURE VERIFICATION HANDLER
    handler: async function (response) {
      try {
        const verifyRes = await fetch("/.netlify/functions/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            templateSlug,
            storyId,
          }),
        });

        const verifyData = await verifyRes.json().catch(() => ({}));

        if (verifyRes.ok && verifyData.verified && verifyData.paymentProofToken) {
          // Success: verified by server cryptographic signature
          if (onSuccess) {
            onSuccess({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
              paymentProofToken: verifyData.paymentProofToken,
              invoiceRef: verifyData.invoiceRef,
              amountINR: 9,
              isServerVerified: true,
            });
          }
          return;
        }

        // Verification failed
        console.error("[SECURITY REJECTION] Payment signature verification failed:", verifyData);
        if (onFailure) {
          onFailure(verifyData.error || "Payment verification failed. Access denied.");
        }
      } catch (err) {
        console.error("Verification network error:", err);
        if (onFailure) {
          onFailure("Network error during payment verification. Please contact support.");
        }
      }
    },
  };

  try {
    const rzp = new window.Razorpay(options);
    rzp.on("payment.failed", function (response) {
      console.error("Razorpay Payment Failed:", response.error);
      if (onFailure) {
        onFailure(response.error?.description || "Payment failed. Please try again.");
      }
    });
    rzp.open();
  } catch (err) {
    console.error("Failed to open Razorpay modal:", err);
    if (onFailure) {
      onFailure("Could not open payment window. Please try again.");
    }
  }
}
