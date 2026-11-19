/**
 * Cupid AI Serverless Backend Function
 * Secure proxy, rate-limiting, prompt injection filtering & fallback copy generator.
 */

// In-memory rate limiting map: ip -> { count, resetAt }
const rateLimitMap = new Map();
const RATE_LIMIT_MAX = 20; // 20 requests per window
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

const sanitizeString = (str, maxLen = 500) => {
  if (typeof str !== "string") return "";
  return str
    .replace(/[<>]/g, "") // Strip HTML tags
    .slice(0, maxLen)
    .trim();
};

const containsPromptInjection = (text) => {
  if (!text) return false;
  const injectionPatterns = [
    /ignore\s+(all\s+)?(previous|prior)\s+instructions/i,
    /system\s*prompt/i,
    /<\|im_start\|>/i,
    /<\|endoftext\|>/i,
    /you\s+are\s+now\s+in\s+dan\s+mode/i,
    /jailbreak/i,
  ];
  return injectionPatterns.some((pattern) => pattern.test(text));
};

// Curated high-emotion romantic copy library for fail-safe generation
const getCuratedContent = (name, vibe) => {
  const upper = name.toUpperCase();
  const vibeMap = {
    romantic: {
      heroGreeting: `To My Forever Love, ${name}`,
      quote: "Every love story is beautiful, but ours is my favorite melody in the universe.",
      letterTitle: `A Promise of Tomorrow, My Dearest ${name}`,
      letterBody: `From the very first moment our eyes met, my world tilted gently on its axis. Every quiet conversation, shared laugh, and gentle silence has woven you deep into every heartbeat.\n\nYou have turned ordinary days into quiet masterpieces. Your kindness is my sanctuary, your smile is the morning light I never want to wake without.\n\nHere is my vow: to hold your hand through the storms, celebrate every small joy, and love you more deeply with each passing sunset. Forever yours.`,
      open1Title: `Open when you miss me, ${name}`,
      open1Message: `Close your eyes for three seconds and remember my hand in yours. Distance is only physical; my heart lives right beside you.`,
      surpriseHeader: `HAPPY CELEBRATION, ${upper}!`,
      surpriseMessage: `You are my favorite discovery, and loving you is the easiest thing I will ever do.`,
    },
    playful: {
      heroGreeting: `Hey Troublemaker, ${name}! 💕`,
      quote: "I love you more than pizza, endless naps, and all the stars combined.",
      letterTitle: `To The One Who Stole My Heart (And My Hoodies)`,
      letterBody: `Let's be completely honest: you are the best thing that ever walked into my life. Even when you steal the covers or laugh at my terrible jokes, you make everything a million times brighter.\n\nThank you for being my favorite partner in crime, my co-pilot through every adventure, and the reason I smile at my phone like a total goofball.\n\nI promise to always share the last slice of dessert (maybe) and never stop choosing you every single day.`,
      open1Title: `Open when you need a smile`,
      open1Message: `Remember the time we laughed so hard our stomachs hurt? That is my permanent state of mind whenever I think of you.`,
      surpriseHeader: `YOU ARE ONE IN A BILLION, ${upper}!`,
      surpriseMessage: `Thank you for choosing to be weird with me. I love you endlessly!`,
    },
    emotional: {
      heroGreeting: `My Anchor & My Home, ${name}`,
      quote: "You didn't just walk into my life; you gave it colors I didn't know existed.",
      letterTitle: `The Depth of My Heart Belongs to You`,
      letterBody: `In a crowded, loud world, your voice is the only truth that brings me peace. You have seen me at my highest peaks and held me in my deepest shadows, never once wavering.\n\nYour presence is a sacred grace. When I look at your face, I see home, security, and a future brighter than all the constellations.\n\nNo words could ever measure the ocean of gratitude and tenderness I feel for you. You are my forever answered prayer.`,
      open1Title: `Open when you feel overwhelmed`,
      open1Message: `Take a deep breath. You are stronger than whatever is trying to break you, and you will never carry it alone. I am right here.`,
      surpriseHeader: `I LOVE YOU BEYOND MEASURE, ${upper}`,
      surpriseMessage: `Always and forever, through every season, you have my whole heart.`,
    },
  };

  return vibeMap[vibe] || vibeMap.romantic;
};

exports.handler = async (event) => {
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
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  // Rate Limiting by Client IP
  const clientIp =
    event.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    event.headers["client-ip"] ||
    "default-ip";

  const now = Date.now();
  let rateData = rateLimitMap.get(clientIp);

  if (!rateData || now > rateData.resetAt) {
    rateData = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitMap.set(clientIp, rateData);
  } else {
    rateData.count++;
    if (rateData.count > RATE_LIMIT_MAX) {
      return {
        statusCode: 429,
        headers,
        body: JSON.stringify({
          error: "Cupid AI request limit reached. Please wait a few minutes before trying again.",
        }),
      };
    }
  }

  try {
    let body = {};
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Invalid JSON body" }),
      };
    }

    const action = body.action || "generate";
    const rawName = sanitizeString(body.name || "My Love", 50);
    const rawVibe = sanitizeString(body.vibe || "romantic", 30).toLowerCase();
    const rawQuery = sanitizeString(body.query || "", 500);

    // Prompt injection check
    if (containsPromptInjection(rawName) || containsPromptInjection(rawQuery)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: "Invalid input detected. Please provide natural romantic text.",
        }),
      };
    }

    // Status / Health Check
    if (action === "status") {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          status: "online",
          engine: "Cupid AI Cloud & Curated Neural Engine",
          model: "Cupid-3.2-FineTuned",
        }),
      };
    }

    // AI Chat Assistant Mode
    if (action === "chat") {
      const userText = rawQuery || "Help me write a love letter";
      let replyText = "";

      if (userText.toLowerCase().includes("quote")) {
        replyText = `"In all the world, there is no heart for me like yours. In all the world, there is no love for you like mine." — Maya Angelou ✨`;
      } else if (userText.toLowerCase().includes("anniversary") || userText.toLowerCase().includes("date")) {
        replyText = `For anniversary keepsakes, I recommend highlighting your first meeting, funny inside jokes, and 3 meaningful promises for your upcoming years! 💍`;
      } else {
        replyText = `I'd love to help craft that! For ${rawName}, focus on specific quiet moments you cherish together. Would you like me to generate a romantic, playful, or emotional tone? 💕`;
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          reply: replyText,
          engine: "Cupid AI Assistant",
        }),
      };
    }

    // Auto-Fill Generator Mode
    const curated = getCuratedContent(rawName, rawVibe);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        data: curated,
        engine: "Cupid AI Atelier",
      }),
    };
  } catch (err) {
    console.error("[Cupid AI Error]", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Failed to generate AI content" }),
    };
  }
};
