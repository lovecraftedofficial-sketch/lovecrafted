/**
 * Production Netlify Serverless Story Retriever for Supabase
 * Restricts query to published stories and safe public fields.
 * Strips owner_phone, payment_id, invoice_ref, and internal metadata.
 */

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=60", // Short cache for published static stories
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method Not Allowed" }),
    };
  }

  const rawStoryId = event.queryStringParameters?.storyId;

  if (!rawStoryId || typeof rawStoryId !== "string") {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Missing or invalid storyId parameter" }),
    };
  }

  const storyId = rawStoryId.slice(0, 64);
  const SUPABASE_URL = (process.env.SUPABASE_URL || "https://jkszpflktmicbwfkowqx.supabase.co").replace(/\/$/, "");
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      // SECURITY: Select only non-sensitive public columns and enforce status=eq.published
      const safeFields = "id,template_slug,title,content,status,created_at";
      const queryUrl = `${SUPABASE_URL}/rest/v1/stories?id=eq.${encodeURIComponent(
        storyId
      )}&status=eq.published&select=${safeFields}&limit=1`;

      const res = await fetch(queryUrl, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      });

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const data = rows[0];
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              success: true,
              storyId: data.id,
              templateSlug: data.template_slug,
              title: data.title,
              content: typeof data.content === "string" ? JSON.parse(data.content) : data.content,
              status: data.status,
              createdAt: data.created_at,
            }),
          };
        }
      }
    } catch (err) {
      console.warn("[get-story DB error]", err);
    }
  }

  return {
    statusCode: 404,
    headers,
    body: JSON.stringify({ error: "Story not found or not published" }),
  };
};
