const express = require("express");
const path = require("path");

module.exports = function (app) {
  app.use(express.json());

  // Function handler helper
  const handleFunction = (fnPath) => async (req, res) => {
    try {
      // Clear require cache in development for hot reloading of function logic
      delete require.cache[require.resolve(fnPath)];
      const { handler } = require(fnPath);

      const event = {
        httpMethod: req.method,
        path: req.path,
        headers: req.headers,
        queryStringParameters: req.query,
        body: typeof req.body === "object" ? JSON.stringify(req.body) : req.body || "",
      };

      const response = await handler(event, {});
      if (response.headers) {
        Object.entries(response.headers).forEach(([key, val]) => {
          res.setHeader(key, val);
        });
      }
      res.status(response.statusCode || 200).send(response.body);
    } catch (err) {
      console.error(`[Local Function Error: ${fnPath}]`, err);
      res.status(500).json({ error: "Internal Server Error in Local Function" });
    }
  };

  const analyticsAuthPath = path.resolve(__dirname, "../netlify/functions/analytics-auth.js");
  const analyticsPath = path.resolve(__dirname, "../netlify/functions/analytics.js");
  const createOrderPath = path.resolve(__dirname, "../netlify/functions/create-order.js");
  const verifyPaymentPath = path.resolve(__dirname, "../netlify/functions/verify-payment.js");
  const saveStoryPath = path.resolve(__dirname, "../netlify/functions/save-story.js");
  const getStoryPath = path.resolve(__dirname, "../netlify/functions/get-story.js");
  const cupidAiPath = path.resolve(__dirname, "../netlify/functions/cupid-ai.js");
  const razorpayWebhookPath = path.resolve(__dirname, "../netlify/functions/razorpay-webhook.js");

  // Mount API & Netlify functions endpoints for seamless local testing
  app.all(["/api/analytics-auth", "/.netlify/functions/analytics-auth"], handleFunction(analyticsAuthPath));
  app.all(["/api/analytics", "/.netlify/functions/analytics"], handleFunction(analyticsPath));
  app.all(["/api/create-order", "/.netlify/functions/create-order"], handleFunction(createOrderPath));
  app.all(["/api/verify-payment", "/.netlify/functions/verify-payment"], handleFunction(verifyPaymentPath));
  app.all(["/api/save-story", "/.netlify/functions/save-story"], handleFunction(saveStoryPath));
  app.all(["/api/get-story", "/.netlify/functions/get-story"], handleFunction(getStoryPath));
  app.all(["/api/cupid-ai", "/.netlify/functions/cupid-ai"], handleFunction(cupidAiPath));
  app.all(["/api/razorpay-webhook", "/.netlify/functions/razorpay-webhook"], handleFunction(razorpayWebhookPath));
};
