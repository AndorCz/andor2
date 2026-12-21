import { GoogleGenAI } from '@google/genai'
import { illustrationStyleAffixes, storytellerInstructions, getResponseSchema } from '@lib/solo/solo'

export const getStorytellerParams = (concept, history, npcSlugs, systemInstruction) => {
  const illustrationStyleAffix = illustrationStyleAffixes[concept.illustration_style] || 'ink'
  const responseSchema = getResponseSchema(illustrationStyleAffix)

  if (npcSlugs) { responseSchema.properties.character.properties.slug.enum = npcSlugs } // Update the enum with available NPC slugs
  if (!systemInstruction) { systemInstruction = storytellerInstructions }

  return {
    model: 'gemini-2.5-pro',
    config: {
      safetySettings: [{ category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }, { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' }],
      thinkingConfig: { thinkingBudget: 200 },
      candidateCount: 1,
      responseMimeType: 'application/json',
      responseSchema,
      systemInstruction
    },
    history
  }
}

export function getAI (env) {
  if (!env.PRIVATE_GEMINI) { throw new Error('Gemini není nakonfigurováno') }
  return new GoogleGenAI({ apiKey: env.PRIVATE_GEMINI })
}

// Keep provider error details out of API responses, logs and stored generation errors.
export async function generateContent (ai, params) {
  try {
    return await ai.models.generateContent(params)
  } catch {
    throw new Error('Generování obsahu pomocí Gemini selhalo')
  }
}

export function getChat (env, params) {
  const ai = getAI(env)
  return ai.chats.create(params)
}
