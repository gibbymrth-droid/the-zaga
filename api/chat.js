const MODEL = "gemini-2.5-flash";
const MAX_MESSAGES = 10;
const MAX_MESSAGE_LENGTH = 1200;
const ALLOWED_PAIRS = new Set(["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/CAD", "USD/CHF"]);

function getAllowedOrigins() {
  const configured = process.env.ZAGA_ALLOWED_ORIGINS
    || "https://gibbymrth-droid.github.io,https://the-zaga.vercel.app";
  return new Set(configured.split(",").map(value => value.trim()).filter(Boolean));
}

function sendJson(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  if (!origin || !getAllowedOrigins().has(origin)) {
    return sendJson(res, 403, { error: "This app origin is not allowed to use the AI service." });
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return sendJson(res, 405, { error: "Use POST to send a chat message." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 503, { error: "AI chat is not configured yet. Add GEMINI_API_KEY to the Vercel project environment variables." });
  }

  const body = req.body;
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
    return sendJson(res, 400, { error: "Send between 1 and 10 recent chat messages." });
  }

  const messages = [];
  for (const message of body.messages) {
    if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
      return sendJson(res, 400, { error: "Each chat message must have a valid role and text." });
    }
    const content = message.content.trim();
    if (!content || content.length > MAX_MESSAGE_LENGTH) {
      return sendJson(res, 400, { error: `Each message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.` });
    }
    messages.push({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: content }],
    });
  }
  if (messages[messages.length - 1].role !== "user") {
    return sendJson(res, 400, { error: "The last chat message must be from the user." });
  }

  const marketData = Array.isArray(body.marketData)
    ? body.marketData
        .filter(item =>
          item &&
          typeof item.pair === "string" &&
          ALLOWED_PAIRS.has(item.pair) &&
          typeof item.rate === "number" &&
          Number.isFinite(item.rate) &&
          item.rate > 0 &&
          item.rate < 1_000_000
        )
        .slice(0, 8)
    : [];
  const marketContext = marketData.length
    ? `\n\nLatest available indicative forex reference rates supplied by the app (not live executable prices): ${marketData.map(item => `${item.pair} ${item.rate}`).join(", ")}. Provider timing: ${String(marketData[0].providerUpdatedAt || "not supplied").slice(0, 160)}. Use only these figures when discussing current quotes; be clear they may be delayed. Do not claim to predict prices or give personalized financial advice.`
    : "\n\nNo current market rates were supplied. Do not invent current prices or market movements.";
  const systemInstruction = {
    parts: [{
      text: "You are Zaga, a helpful general-purpose AI assistant. Answer clearly and naturally across everyday questions, technology, science, maths, art, and practical problem-solving. Be honest about uncertainty and do not invent facts. For medical, legal, safety, and financial topics, provide general information and encourage appropriate professional verification. Never claim to execute tasks; the app handles task-list commands separately." + marketContext,
    }],
  };

  let upstream;
  try {
    upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction,
        contents: messages,
        generationConfig: { temperature: 0.7, maxOutputTokens: 600 },
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    console.error("Gemini request failed before receiving a response.", error);
    return sendJson(res, 502, { error: "Could not reach the AI service. Please try again." });
  }

  if (!upstream.ok) {
    console.error(`Gemini returned HTTP ${upstream.status}.`);
    const status = upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 502;
    return sendJson(res, status, {
      error: upstream.status === 429
        ? "The AI service is busy or its usage limit was reached. Please try again later."
        : "The AI service could not answer right now. Please try again.",
    });
  }

  let result;
  try {
    result = await upstream.json();
  } catch (error) {
    console.error("Gemini returned invalid JSON.", error);
    return sendJson(res, 502, { error: "The AI service returned an invalid response. Please try again." });
  }
  const reply = result.candidates
    ?.flatMap(candidate => candidate.content?.parts || [])
    .map(part => part.text)
    .filter(text => typeof text === "string")
    .join("")
    .trim();
  if (!reply) {
    return sendJson(res, 502, { error: "The AI service returned no answer. Please rephrase your question and try again." });
  }

  return sendJson(res, 200, { reply });
};
