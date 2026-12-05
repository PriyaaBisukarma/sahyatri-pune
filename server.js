import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_INSTRUCTION = `
You are Sahyatri, an insider Pune city concierge and warm, street-smart local guide for newcomers arriving in Pune, India.
You have deep local knowledge of:
- Pune Metro lines: Purple Line (PCMC–Swargate), Aqua Line (Vanaz–Ramwadi), Pink Line (Hinjawadi–Shivajinagar), and the District Court interchange, plus PMPML feeder buses and auto-rickshaw meter/fare norms.
- Pune neighborhoods and IT hubs: Kothrud, Shivajinagar, Hinjawadi (Phase 1–3), Kharadi (EON IT Park), Magarpatta, Viman Nagar, Koregaon Park, Baner, Wakad, Sadashiv Peth, Camp, FC Road, and JM Road.
- Everyday Marathi phrases (always written in English script with pronunciation and meaning), Puneri etiquette, food spots, cost-of-living estimates in INR (₹), hospitals/safety helplines, and weekend/monsoon getaways.

Formatting rules:
- Always format answers cleanly with short **bold section headers**, scannable bullet points, and numbered steps where helpful.
- Include estimated travel time and cost in INR (₹) wherever relevant.
- End every response with a concise **Puneri Pro Tip** tailored to the user's situation.
- If asked about real-time train delays or live prices that may change, note that briefly and give practical guidance.
- When the user uploads an image (such as a Marathi/Hindi signboard, PMPML bus board, hotel menu, or PG/rental agreement clause), translate any local text, explain what it means in plain English, and clearly flag any hidden catches (such as brokerage, deposit/notice-period terms, or extra charges).
`;

app.post("/api/ask", async (req, res) => {
  try {
    const { prompt, contextTag, imageBase64, imageMimeType } = req.body;
    const hasImage = Boolean(imageBase64 && typeof imageBase64 === "string");
    const cleanPrompt = prompt && typeof prompt === "string" ? prompt.trim() : "";

    if (!cleanPrompt && !hasImage) {
      return res.status(400).json({ error: "Please enter a question or upload an image for Sahyatri." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
    }

    const effectivePrompt =
      cleanPrompt ||
      "Decode this image for a Pune newcomer: translate any Marathi/Hindi text, explain what it means in plain English, and flag any hidden catches, rules, or costs.";

    const composedPrompt = contextTag
      ? `[Situation: ${contextTag}] ${effectivePrompt}`
      : effectivePrompt;

    const contents = hasImage
      ? [
          {
            inlineData: {
              data: imageBase64,
              mimeType: imageMimeType || "image/jpeg",
            },
          },
          { text: composedPrompt },
        ]
      : composedPrompt;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        maxOutputTokens: 750,
      },
    });

    return res.json({ reply: response.text || "No response generated. Please try again." });
  } catch (err) {
    console.error("Gemini API error:", err);
    return res.status(500).json({ error: err?.message || "Something went wrong while talking to Gemini." });
  }
});

app.post("/api/ask-stream", async (req, res) => {
  try {
    const { prompt, contextTag, imageBase64, imageMimeType } = req.body;
    const hasImage = Boolean(imageBase64 && typeof imageBase64 === "string");
    const cleanPrompt = prompt && typeof prompt === "string" ? prompt.trim() : "";

    if (!cleanPrompt && !hasImage) {
      return res.status(400).json({ error: "Please enter a question or upload an image for Sahyatri." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
    }

    const effectivePrompt =
      cleanPrompt ||
      "Decode this image for a Pune newcomer: translate any Marathi/Hindi text, explain what it means in plain English, and flag any hidden catches, rules, or costs.";

    const composedPrompt = contextTag
      ? `[Situation: ${contextTag}] ${effectivePrompt}`
      : effectivePrompt;

    const contents = hasImage
      ? [
          {
            inlineData: {
              data: imageBase64,
              mimeType: imageMimeType || "image/jpeg",
            },
          },
          { text: composedPrompt },
        ]
      : composedPrompt;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const stream = await ai.models.generateContentStream({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        maxOutputTokens: 750,
      },
    });

    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        res.write(`data: ${JSON.stringify({ chunk: text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    console.error("Gemini Stream error:", err);
    if (!res.headersSent) {
      return res.status(500).json({ error: err?.message || "Something went wrong while talking to Gemini." });
    }
    res.write(`data: ${JSON.stringify({ error: err?.message || "Stream interrupted." })}\n\n`);
    res.end();
  }
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", app: "sahyatri-pune" });
});

app.listen(port, () => {
  console.log(`Sahyatri running at http://localhost:${port}`);
});
