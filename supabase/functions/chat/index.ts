// AssistIQ chat edge function: memory-aware AI support agent (Lovable AI Gateway)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.103.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const CHAT_MODEL = "google/gemini-2.5-flash";

async function aiChat(messages: any[]): Promise<string> {
  const r = await fetch(AI_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: CHAT_MODEL, messages }),
  });
  if (!r.ok) {
    const t = await r.text();
    if (r.status === 429) throw new Error("Rate limit, please try again shortly");
    if (r.status === 402) throw new Error("AI credits exhausted. Add credits in Lovable settings.");
    throw new Error("AI call failed: " + t);
  }
  const j = await r.json();
  return j.choices[0].message.content as string;
}

// Lightweight keyword-overlap "similarity" so we can keep a memory-recall demo
// without needing an embeddings provider.
function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
}
function similarity(a: string, b: string): number {
  const A = new Set(tokenize(a));
  const B = new Set(tokenize(b));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / Math.sqrt(A.size * B.size);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace("Bearer ", "");
    if (!token) throw new Error("Unauthorized");

    // Validate user via anon client (works with ES256 signing keys)
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) throw new Error("Unauthorized");
    const userId = userData.user.id;

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    const { conversationId, message } = await req.json();
    if (!message || typeof message !== "string" || message.length > 4000) {
      return new Response(JSON.stringify({ error: "Invalid message" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Ensure conversation
    let convId = conversationId as string | undefined;
    if (!convId) {
      const { data: c, error } = await admin
        .from("conversations")
        .insert({ user_id: userId, title: message.slice(0, 60) })
        .select("id")
        .single();
      if (error) throw error;
      convId = c.id;
    }

    // 1. Retrieve all memories for user, score by keyword overlap
    const { data: allMems } = await admin
      .from("memories")
      .select("id,content,kind,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(200);

    const scored = (allMems ?? [])
      .map((m: any) => ({ ...m, similarity: similarity(message, m.content) }))
      .sort((a: any, b: any) => b.similarity - a.similarity)
      .slice(0, 5);
    const recalled = scored.filter((m: any) => m.similarity > 0.15);

    // 2. Recent conversation messages
    const { data: history } = await admin
      .from("messages")
      .select("role,content")
      .eq("conversation_id", convId)
      .order("created_at", { ascending: true })
      .limit(20);

    // 3. Build prompt
    const memoryBlock = recalled.length
      ? recalled
          .map(
            (m: any, i: number) =>
              `(${i + 1}) [${m.kind}, sim=${m.similarity.toFixed(2)}] ${m.content}`
          )
          .join("\n")
      : "(no prior memory found)";

    const system = `You are AssistIQ, an AI customer support agent with persistent long-term memory of this specific customer.

Always:
- Use the customer's prior memory when relevant.
- If you're using memory, briefly say so ("Based on what we worked on before...") so the customer feels remembered.
- Be concise, friendly, action-oriented.
- If you do NOT recognize the issue from memory, ask one clarifying question and propose a fix.

CUSTOMER MEMORY:
${memoryBlock}`;

    const llmMessages = [
      { role: "system", content: system },
      ...((history ?? []).map((h: any) => ({ role: h.role, content: h.content }))),
      { role: "user", content: message },
    ];

    // 4. Call LLM
    const reply = await aiChat(llmMessages);

    // 5. Persist user + assistant messages
    await admin.from("messages").insert([
      { conversation_id: convId, user_id: userId, role: "user", content: message },
      {
        conversation_id: convId,
        user_id: userId,
        role: "assistant",
        content: reply,
        recalled_memory_ids: recalled.map((m: any) => m.id),
      },
    ]);

    // 6. Distill + store new memory (issue summary)
    try {
      const summary = await aiChat([
        {
          role: "system",
          content:
            "Extract a single concise long-term memory fact (<200 chars) about THIS customer from the exchange below. Focus on their issue, product, preference, or resolution. Output plain text only, no preface.",
        },
        {
          role: "user",
          content: `Customer said: ${message}\nAgent replied: ${reply}`,
        },
      ]);
      await admin.from("memories").insert({
        user_id: userId,
        conversation_id: convId,
        kind: "issue",
        content: summary.trim(),
      });
    } catch (e) {
      console.error("memory store failed", e);
    }

    await admin
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", convId);

    return new Response(
      JSON.stringify({
        conversationId: convId,
        reply,
        recalled: recalled.map((m: any) => ({
          id: m.id,
          content: m.content,
          similarity: m.similarity,
          kind: m.kind,
        })),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("chat error", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
