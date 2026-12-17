import { NextRequest } from 'next/server';
import { GoogleGenAI, Type, FinishReason } from '@google/genai';
import { readingPrompt } from '@/lib/prompts/reading';
import { validReading, readingText, citedSources, type Reading } from '@/lib/ai/reading';
import { buildWritingAssistantPrompt } from '@/lib/prompts/writing-assistant';
import { rateLimit } from '@/lib/rate-limit';
import { requireUser, isAuthError } from '@/lib/auth';
import { enforceAiQuota } from '@/lib/ai-quota';
import { AI_MODEL, SAFETY_SETTINGS, AI_CONFIG } from '@/lib/ai-config';
import { getErrorStatus } from '@/lib/api-error';
import { ok, err, statusToCode, makeRequestId } from '@/lib/api-response';
import { withRetry } from '@/lib/ai/retry';
import { createRouteLogger } from '@/lib/logger';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const requestId = makeRequestId();
  const log = createRouteLogger({ endpoint: '/api/audit', requestId });
  const limited = await rateLimit(req, { maxRequests: 10, windowMs: 60000 });
  if (limited) return limited;

  const authResult = await requireUser();
  if (isAuthError(authResult)) return authResult;

  try {
    const body = await req.json();
    const { userInput, language } = body;
    const reading: Reading | undefined = body.reading;
    if (reading !== undefined && (!validReading(reading) || reading.task !== 'continuity')) {
      return err('validation_failed', 'A continuity check needs story evidence.', 400);
    }
    const storyContext = reading ? readingText(reading) : typeof body.storyContext === 'string' ? body.storyContext : '';

    if (typeof userInput !== 'string' || !userInput.trim()) {
      return err('validation_failed', 'Missing required field: userInput', 400);
    }
    if (typeof language !== 'string' || !language.trim()) {
      return err('validation_failed', 'Missing required field: language', 400);
    }

    const totalLength = (storyContext?.length || 0) + (userInput?.length || 0);
    if (totalLength > 500000) {
      return err('validation_failed', 'Request payload too large (max 500KB of text)', 413);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return err('internal_error', 'API key not configured', 500);
    }

    // Meter AFTER validation + config checks so a malformed request or a
    // server misconfig never burns the user's monthly AI allowance.
    const quotaResponse = await enforceAiQuota(authResult, { requestId });
    if (quotaResponse) return quotaResponse;

    const ai = new GoogleGenAI({ apiKey });
    const systemPrompt = reading ? readingPrompt(language, reading) : buildWritingAssistantPrompt(language);

    const prompt = reading ? JSON.stringify({ sources: JSON.parse(storyContext), proposal: userInput }) : `<story_context>
${storyContext}
</story_context>

Perform a Continuity Audit on the following requested idea/scene:
<user_request>
${userInput}
</user_request>

Analyze it against the established canon. Check for these specific dimensions:
1. CHARACTER LOGIC: Does this action match the character's current emotional state, pressure level, knowledge, and hidden needs? Would they actually do/say this given their trust and tension levels with other characters?
2. TIMELINE CONSISTENCY: Does this fit the chronological sequence? Are there impossible time jumps or events happening out of order?
3. RELATIONSHIP INTEGRITY: Does character interaction match their established trust% and tension% levels? Would characters who distrust each other suddenly cooperate?
4. CANON CONTRADICTIONS: Does this break any confirmed-canon facts, world rules, or established lore?
5. FORESHADOWING COHERENCE: Does this ignore planted setups or contradict hinted payoffs? Are there setups that could be paid off here?
6. TONE AND PACING: Does this fit the established style profile and current arc pacing? Is it too fast or too slow for this point in the story?
7. WORLD RULES: Does this violate any established world rules, magic systems, or internal logic?

For each risk found, explain which specific story element it contradicts and why.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
      model: AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: systemPrompt,
        safetySettings: SAFETY_SETTINGS,
        temperature: AI_CONFIG.audit.temperature,
        maxOutputTokens: AI_CONFIG.audit.maxOutputTokens,
        // Disable gemini-2.5-flash "thinking": reasoning tokens bill against
        // maxOutputTokens and can empty the JSON body — which this route would
        // otherwise mis-report as a clean audit (see the empty-text guard below).
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING, description: "'Clear', 'Warnings', or 'Contradictions'" },
            risks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  level: { type: Type.STRING, description: "'Low', 'Medium', or 'High'" },
                  description: { type: Type.STRING },
                  rootCause: { type: Type.STRING, description: reading ? 'A short exact quote from a cited source' : 'The specific canon element, character state, or story fact that this conflicts with' },
                  affectedElements: { type: Type.ARRAY, description: reading ? 'Matching source IDs such as S1' : 'Affected elements', items: { type: Type.STRING } }
                }
              }
            },
            suggestedCorrections: { type: Type.ARRAY, items: { type: Type.STRING } },
            safeVersion: { type: Type.STRING, description: reading ? 'Always empty' : 'A version that respects canon while preserving the user\'s creative intent as closely as possible' }
          }
        }
      }
      }),
    );

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason && finishReason !== 'STOP' && finishReason !== FinishReason.MAX_TOKENS) {
      return err('upstream_unavailable', 'The audit could not be completed.', 502);
    }

    // A truncated or empty upstream response must NEVER be reported as a clean
    // continuity audit — that silently tells the writer "no problems found" when
    // the audit never actually ran. Surface it as an upstream failure instead.
    if (finishReason === FinishReason.MAX_TOKENS) {
      log.error('audit response hit MAX_TOKENS; truncated output');
      return err('upstream_unavailable', 'The audit response was cut off. Please try again with a shorter idea.', 502);
    }
    const rawText = response.text;
    if (!rawText) {
      log.error('audit returned empty response', undefined, { finishReason });
      return err('upstream_unavailable', 'The audit could not be completed right now. Please try again.', 502);
    }
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      log.error('Gemini returned invalid audit JSON');
      return err('parse_error', 'AI returned an invalid response. Please try again.', 502);
    }
    if (!result || !['Clear', 'Warnings', 'Contradictions'].includes(result.status) ||
        !Array.isArray(result.risks) || (result.status === 'Clear') !== (result.risks.length === 0)) {
      return err('parse_error', 'Incomplete continuity check.', 502);
    }
    const risks = [];
    for (const risk of result.risks) {
      if (!risk || !['Low', 'Medium', 'High'].includes(risk.level) ||
          typeof risk.description !== 'string' || !risk.description.trim()) {
        return err('parse_error', 'Invalid continuity finding.', 502);
      }
      const quote = typeof risk.rootCause === 'string' ? risk.rootCause.trim() : '';
      const ids = reading ? citedSources(risk.affectedElements, reading).filter(id => {
        const source = reading.sources[Number(id.slice(1)) - 1];
        return quote && (source.text.includes(quote) || source.title.includes(quote));
      }) : risk.affectedElements;
      risks.push({
        level: risk.level, description: risk.description, affectedElements: ids,
        rootCause: !reading || ids.length ? quote : '',
      });
    }
    return ok({
      status: result.status, risks,
      suggestedCorrections: Array.isArray(result.suggestedCorrections)
        ? result.suggestedCorrections.filter((s: unknown) => typeof s === 'string') : [],
      safeVersion: !reading && typeof result.safeVersion === 'string' ? result.safeVersion : '',
    });

  } catch (error: unknown) {
    log.error('Audit API error', error);
    const status = getErrorStatus(error);
    return err(statusToCode(status), 'Failed to perform audit', status);
  }
}
