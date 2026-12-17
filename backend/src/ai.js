import Groq from "groq-sdk";

export const groqModel = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

export function getGroqClient({ timeoutMs = 30_000 } = {}) {
  if (!process.env.GROQ_API_KEY) return null;
  return new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: timeoutMs });
}

export function parseJson(raw) {
  if (!raw) return null;
  let text = raw.trim();
  const fenced = text.match(/\{[\s\S]*\}/);
  if (fenced) text = fenced[0];
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function queryGroq(messages, options = {}) {
  const client = getGroqClient({ timeoutMs: options.timeoutMs ?? 30_000 });
  if (!client) throw new Error("GROQ_API_KEY is not configured.");
  const completion = await client.chat.completions.create({
    model: groqModel,
    messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 800,
    stream: Boolean(options.stream),
  });
  return completion;
}
