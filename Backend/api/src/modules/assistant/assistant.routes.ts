import { askAssistantBody, assistantAnswer } from '@books/shared';

import * as controller from './assistant.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * M24 - `selfService`: every signed-in person may ask (Q-AI-01). What they are answered is limited by their permissions in
 * the service. The low limit is there because a real language model costs money per question.
 */
export const assistantRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/assistant/ask',
    { config: { selfService: true, requiredFeature: 'feature.assistant', rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags: ['assistant'], body: askAssistantBody, response: { 200: assistantAnswer } } },
    controller.ask,
  );
};
