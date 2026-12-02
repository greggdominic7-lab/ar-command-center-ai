import { timingSafeEqual } from "node:crypto";

export default async function handler(request) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "null",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store"
  };

  const reply = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const accessToken = process.env.AR_ACCESS_TOKEN;

  if (!apiKey || !accessToken || accessToken.length < 32) {
    return reply({ error: "Server configuration required" }, 503);
  }

  const supplied = Buffer.from(
    request.headers.get("Authorization") || ""
  );
  const expected = Buffer.from(`Bearer ${accessToken}`);

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return reply({ error: "Unauthorized" }, 401);
  }

  try {
    const { prompt } = await request.json();

    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 6000
    ) {
      return reply({ error: "Invalid prompt" }, 400);
    }

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "gpt-5.4-mini",
          store: false,
          max_output_tokens: 3000,
          instructions:
            "You are an AR operations assistant. " +
            "Research public business contacts using reliable sources. " +
            "Prioritize accounts payable contacts. " +
            "Provide source URLs. Never invent contact information. " +
            "Clearly distinguish confirmed public information from unverified leads.",
          tools: [{ type: "web_search" }],
          input: prompt
        })
      }
    );

    if (!response.ok) {
      return reply({
        error: "OpenAI request failed",
        upstream_status: response.status
      }, 502);
    }

    const data = await response.json();

    const parts = (data.output || [])
      .filter(item => item.type === "message")
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text");

    return reply({
      text: parts.map(item => item.text).join("\n"),
      citations: parts.flatMap(item => item.annotations || [])
    });

  } catch {
    return reply({ error: "Request failed" }, 500);
  }
}
