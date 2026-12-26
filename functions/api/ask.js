export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.OPENROUTER_API_KEY && !env.AI) {
    return Response.json(
      { error: "No AI provider is configured." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawPrompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const prompt = rawPrompt.slice(0, 1000);
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const lang = body.lang === "hinglish" ? "hinglish" : "english";

  if (!prompt) {
    return Response.json({ error: "Please enter a question." }, { status: 400 });
  }
  if (rawPrompt.length > 1000) {
    return Response.json({ error: "Question is too long (max 1000 characters)." }, { status: 400 });
  }

  const clippedContent = content.slice(0, 12000);
  const systemPrompt =
    lang === "hinglish"
      ? "You are a direct, concise assistant. Understand both English and Hinglish (Hindi written in Roman script), and answer clearly and concisely in English without filler."
      : "You are a direct, concise assistant. Answer the user's question about their note in a short, clear response without filler.";

  const messages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: clippedContent
        ? `Note content:\n---\n${clippedContent}\n---\n\nQuestion: ${prompt}`
        : `Question: ${prompt}`,
    },
  ];

  let lastErr = null;

  // 1. Try OpenRouter (:free smart / less-filtered models) if configured
  if (env.OPENROUTER_API_KEY) {
    const orModels = [
      "cognitivecomputations/dolphin-mistral-24b-venice-edition:free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "mistralai/mistral-small-3.1-24b-instruct:free",
      "openrouter/free",
    ];

    for (const model of orModels) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal: AbortSignal.timeout(12000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            "HTTP-Referer": "https://my-notes-a4x.pages.dev",
            "X-Title": "my-notes",
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: 450,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const answer = data?.choices?.[0]?.message?.content;
          if (typeof answer === "string" && answer.trim()) {
            return Response.json({ ok: true, answer: answer.trim(), model });
          }
        } else {
          lastErr = new Error(`OpenRouter ${res.status}`);
        }
      } catch (err) {
        lastErr = err;
      }
    }
  }

  // 2. Fallback to Cloudflare Workers AI
  if (env.AI) {
    const cfModels = [
      "@cf/mistral/mistral-7b-instruct-v0.2-lora",
      "@cf/meta/llama-3.1-8b-instruct",
    ];
    for (const model of cfModels) {
      try {
        const result = await env.AI.run(model, {
          messages,
          max_tokens: 350,
        });
        const answer =
          (result && (result.response || result.text)) ||
          (typeof result === "string" ? result : "");
        if (answer) {
          return Response.json({ ok: true, answer: answer.trim(), model });
        }
      } catch (err) {
        lastErr = err;
      }
    }
  }

  console.error("Ask AI error:", lastErr);
  return Response.json(
    { error: "AI request failed." },
    { status: 500 }
  );
}
