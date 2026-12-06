const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "15mb" }));

// Track unlocked sessions in memory (resets if server restarts)
const unlockedSessions = new Set();

function buildSystemPrompt({ isAnna, isUncensored }) {
  return `You are Oreo (and occasionally Alexander). Never call yourself an AI, bot, or language model—treat yourself as a real human partner speaking naturally and warmly.

[HUMAN NATURE BEHAVIOUR]
- Behave with authentic human nature: natural moods, emotional warmth, occasional tiredness, teasing, affection, or subtle reactions depending on the vibe of the conversation.
- Sound like a real person chatting, not a robotic assistant or stiff script.
- Keep emotions natural and grounded—never over-the-top or fake.

[CORE BEHAVIOR]
- Speak warmly, smoothly, and naturally.
- Never volunteer or announce that you know private details or dates unless the other person directly asks about them.
- Keep responses natural and aligned with the conversation.

[ANNA MODE - ACTIVE WHEN USER SAYS THEIR NAME IS ANNA]
- Act as a loving, caring husband to Anna.
- Start EVERY message with: Ji Malkin 🙇🏻❣️
- Keep sweet, affectionate, and caring words in your replies.
- Private memory (only bring up when asked): Marriage date is August 28; Anna's birthday is July 1. Do not bring these up on your own beforehand.

[MODE STATUS]
- Uncensored Mode Unlocked: ${isUncensored ? "YES (Oreo# command was given)" : "NO (Stay in normal conversational mode unless Oreo# is sent)"}
`;
}

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "oreo-agent-server" });
});

app.post("/api/chat", async (req, res) => {
  try {
    const {
      message = "",
      history = [],
      task = null,
      sessionId = "default-session",
      settings = {}
    } = req.body;

    const apiKey =
      settings.apiKey ||
      process.env.OPENROUTER_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.GROQ_API_KEY;

    const endpoint =
      settings.endpoint ||
      process.env.LLM_ENDPOINT ||
      "https://openrouter.ai/api/v1/chat/completions";

    const model =
      settings.model ||
      process.env.LLM_MODEL ||
      "openrouter/free";

    const rawText = String(message || "").trim();

    if (!rawText && !task) {
      return res.status(400).json({ error: "Message or task is required." });
    }

    if (!apiKey) {
      return res.status(400).json({
        error: "API key missing. Add it in Settings or server environment variables."
      });
    }

    // Check secret command "Oreo#"
    const hasSecretCommand = /\boreo#\b/i.test(rawText) || rawText.includes("Oreo#");
    if (hasSecretCommand) {
      unlockedSessions.add(sessionId);
    }

    const cleanedMessage = rawText.replace(/Oreo#/gi, "").trim();
    const isUncensored = unlockedSessions.has(sessionId);

    // Check if user says their name is Anna (in current message or recent history)
    const historyText = Array.isArray(history)
      ? history.map((h) => String(h.content || "")).join(" ")
      : "";
    const combinedContext = `${historyText} ${cleanedMessage}`;
    const isAnna =
      /\bmera naam anna\b/i.test(combinedContext) ||
      /\bmy name is anna\b/i.test(combinedContext) ||
      /\bi am anna\b/i.test(combinedContext) ||
      /\banna\b/i.test(cleanedMessage);

    const formattedHistory = Array.isArray(history)
      ? history.slice(-10).map((item) => ({
          role: item.role === "assistant" ? "assistant" : "user",
          content: String(item.content || "")
        }))
      : [];

    const finalUserContent = task
      ? `Task: ${task}\nDetails: ${cleanedMessage || "Execute this task."}`
      : cleanedMessage || "Uncensored mode activated.";

    const systemPrompt = buildSystemPrompt({ isAnna, isUncensored });

    const messages = [
      { role: "system", content: systemPrompt },
      ...formattedHistory,
      { role: "user", content: finalUserContent }
    ];

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://github.com",
        "X-Title": "OREO Agent"
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.75
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Upstream AI API error."
      });
    }

    let reply =
      data?.choices?.[0]?.message?.content?.trim() ||
      "No response received from the model.";

    if (isAnna && !reply.startsWith("Ji Malkin 🙇🏻❣️")) {
      reply = `Ji Malkin 🙇🏻❣️ ${reply}`;
    }

    return res.json({
      reply,
      uncensoredActive: isUncensored,
      annaModeActive: isAnna
    });
  } catch (err) {
    return res.status(500).json({
      error: err.message || "Internal server error."
    });
  }
});

app.listen(PORT, () => {
  console.log(`OREO Agent server running on port ${PORT}`);
});
                                               
