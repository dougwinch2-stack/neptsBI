// neptsBI – ci-tag Edge Function (CI hub slice 1, 12 Dec 2026)
// Takes what someone said (plus van, base and the open issues) and asks Gemini to tidy it into a report:
// short title, category, mood, whether it looks urgent (a SUGGESTION – a person decides), and which open
// issue it matches, if any. The Gemini key lives in Supabase secrets (GEMINI_KEY), never in the page.
// DEMO ONLY: free Gemini tier, made-up data. No real patient or staff data until a paid, contracted service.

const MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-lite-latest";
const FALLBACK = "gemini-flash-latest";
const KEY = Deno.env.get("GEMINI_KEY") ?? "";
const MAX_WORDS_CHARS = 2000; // keeps a free-tier key from being burnt by huge inputs
const MAX_ISSUES = 60;

const CATEGORIES = [
  "Vehicle fault",      // brakes, engine, lights, tyres, doors, tail lift
  "Missing kit",        // spill kit, straps, blankets, chairs – not on the van
  "Stock",              // none in the store / needs reordering
  "Cleanliness",
  "Safety",             // anything that could hurt someone and isn't covered above
  "Idea",               // a suggestion to do something better
  "Other",
];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const schema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING", description: "Plain-English summary, max 8 words, no van reg" },
    category: { type: "STRING", enum: CATEGORIES },
    mood: { type: "STRING", enum: ["Positive", "Neutral", "Frustrated", "Angry", "Worried"] },
    urgent_suggested: { type: "BOOLEAN" },
    urgent_reason: { type: "STRING", description: "One short sentence; empty if not urgent" },
    match_issue_id: { type: "STRING", description: "id of the open issue with the SAME root cause, or empty" },
    match_confidence: { type: "NUMBER", description: "0 to 1" },
    match_reason: { type: "STRING", description: "Why it matches, one short sentence; empty if no match" },
  },
  required: ["title", "category", "mood", "urgent_suggested", "match_issue_id", "match_confidence"],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

function buildPrompt(words: string, vehicle: string, base: string, issues: { id: string; title: string; category?: string; vehicle?: string; base?: string }[]) {
  const list = issues.length
    ? issues.map((i) => `- id ${i.id}: ${i.title}${i.category ? ` [${i.category}]` : ""}${i.vehicle ? ` (van ${i.vehicle})` : ""}${i.base ? ` (${i.base})` : ""}`).join("\n")
    : "(none)";
  return `You help an ambulance (non-emergency patient transport) company log problems and ideas raised by crews.
A crew member said the words below. Turn them into a tidy report.

Rules:
- title: plain English, at most 8 words, what is wrong or what is suggested. Do not include the van reg.
- category: pick the closest from the list.
- urgent_suggested: true if it could hurt a patient or crew, stop a van going out safely, or leaves the van without
  safety kit (spill kit, oxygen, defib, fire extinguisher, restraints) or with a brake, steering or tyre problem.
  This is only a suggestion; a person decides.
- match_issue_id: only if one open issue below has the SAME root cause (the same fault on the same van, or the same
  shortage across vans, e.g. "no spill kits in the store"). Different symptoms or different vans with unrelated
  faults are NOT a match. If unsure, leave it empty and give a low confidence.

Van: ${vehicle || "not given"}
Base: ${base || "not given"}
Open issues:
${list}

Words:
"""${words}"""`;
}

async function ask(model: string, prompt: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
      }),
    });
    if (r.ok) {
      const data = await r.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      try { return JSON.parse(text); } catch { return null; }
    }
    if (![429, 500, 503].includes(r.status)) throw new Error(`Gemini ${r.status}`);
    await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!KEY) return json({ error: "GEMINI_KEY secret not set" }, 500);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Send JSON" }, 400); }

  const words = String(body?.words ?? "").trim().slice(0, MAX_WORDS_CHARS);
  if (words.length < 3) return json({ error: "Nothing to log – say a bit more" }, 400);
  const vehicle = String(body?.vehicle ?? "").slice(0, 20);
  const base = String(body?.base ?? "").slice(0, 60);
  const issues = Array.isArray(body?.open_issues) ? body.open_issues.slice(0, MAX_ISSUES) : [];

  const prompt = buildPrompt(words, vehicle, base, issues);
  try {
    let out = await ask(MODEL, prompt);
    if (!out || !out.title) out = await ask(FALLBACK, prompt);
    if (!out || !out.title) return json({ error: "The AI is busy – try again, or type it in" }, 503);

    // Only accept a match that is one of the issues we actually sent.
    const ids = new Set(issues.map((i: any) => String(i.id)));
    if (!ids.has(String(out.match_issue_id ?? ""))) { out.match_issue_id = ""; out.match_confidence = 0; out.match_reason = ""; }
    if (!CATEGORIES.includes(out.category)) out.category = "Other";

    return json({ ...out, words, vehicle, base, model: MODEL });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 502);
  }
});
