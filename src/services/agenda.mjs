import { findSessionById } from '../data/access.mjs';
import { ServiceError } from './sessions.mjs';

const GEMINI_MODEL = 'gemini-2.5-flash';

export function buildFallbackAgenda({ groupTitle, totalMinutes, goalNotes, notice }) {
  const warmup = Math.max(5, Math.round(totalMinutes * 0.1));
  const core = Math.max(10, Math.round(totalMinutes * 0.7));
  const wrapup = Math.max(5, totalMinutes - warmup - core);
  const focus = goalNotes ? ` focusing on: ${goalNotes}` : '';

  return {
    source: 'fallback',
    notice,
    items: [
      {
        title: 'Review & Warm-up',
        minutes: warmup,
        description: `Quick recap of previous ${groupTitle} material and session goals.`,
      },
      {
        title: 'Core Practice',
        minutes: core,
        description: `Main hands-on study block for ${groupTitle}${focus}.`,
      },
      {
        title: 'Wrap-up & Next Steps',
        minutes: wrapup,
        description: 'Summarize key takeaways, open questions, and topics for next time.',
      },
    ],
  };
}

function parseAgendaItems(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  const items = Array.isArray(parsed) ? parsed : parsed?.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Model returned empty agenda');
  }
  return items.map((item) => ({
    title: String(item.title || '').trim(),
    minutes: Number(item.minutes),
    description: String(item.description || '').trim(),
  }));
}

export async function generateSessionAgenda(
  sessionId,
  { goalNotes = '', fetchImpl = fetch, timeoutMs = 5000, apiKey = process.env.GEMINI_API_KEY } = {}
) {
  const session = findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }

  const totalMinutes = Math.max(
    15,
    Math.round((new Date(session.end_time) - new Date(session.start_time)) / 60000)
  );
  const cleanNotes = String(goalNotes || '').trim();

  if (!apiKey || apiKey === 'your_gemini_key') {
    return buildFallbackAgenda({
      groupTitle: session.group_title,
      totalMinutes,
      goalNotes: cleanNotes,
      notice: 'Fallback agenda used (AI key not configured)',
    });
  }

  const prompt = [
    `Create a concise study session agenda for "${session.group_title}" lasting ${totalMinutes} minutes.`,
    cleanNotes ? `Goal notes: ${cleanNotes}.` : '',
    'Return ONLY valid JSON in the shape {"items":[{"title":"...","minutes":10,"description":"..."}]} whose minutes sum to the session duration.',
  ]
    .filter(Boolean)
    .join(' ');

  const url = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const items = parseAgendaItems(text);

    return {
      source: 'gemini',
      notice: null,
      items,
    };
  } catch {
    return buildFallbackAgenda({
      groupTitle: session.group_title,
      totalMinutes,
      goalNotes: cleanNotes,
      notice: 'Fallback agenda used (AI provider unavailable or timed out)',
    });
  }
}