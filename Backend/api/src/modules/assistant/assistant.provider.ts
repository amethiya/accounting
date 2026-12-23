import type { FeatureLanguage } from '@books/shared/feature-registry';

/** One guide from the app's own help, already limited to what this person may do. */
export interface AssistantGuide {
  id: string;
  title: string;
  description: string;
  steps: readonly string[];
}

/**
 * The language model behind the helper (HANDOFF section 11: mocked locally). It sees the question and these guides only:
 * no company data, no name, no ids of the person. It picks a guide and words a short reply; the steps shown to the
 * person always come from the guide itself, so a model can never invent one.
 */
export interface LlmProvider {
  answer(input: { question: string; language: FeatureLanguage; guides: readonly AssistantGuide[] }): Promise<{ guideId: string | null; reply: string }>;
}

/** The local stand-in: takes the best match and answers with the guide's own words. No network. */
export const localLlmProvider: LlmProvider = {
  answer: async ({ guides }) => {
    const best = guides[0];
    return best ? { guideId: best.id, reply: best.description } : { guideId: null, reply: '' };
  },
};
