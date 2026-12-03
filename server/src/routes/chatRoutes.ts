import { Router } from 'express';
import { z } from 'zod';
import { QUESTION_MAX_LENGTH, QUESTION_MIN_LENGTH, type ChatRequest } from '@bda/shared';
import { Errors } from '../errors/AppError';
import { sendSuccess } from '../http/respond';
import type { ChatService } from '../services/chatService';

const chatRequestSchema = z
  .object({
    question: z
      .string({ error: 'question must be a string' })
      .trim()
      .min(QUESTION_MIN_LENGTH, `question must be at least ${QUESTION_MIN_LENGTH} characters`)
      .max(QUESTION_MAX_LENGTH, `question must be at most ${QUESTION_MAX_LENGTH} characters`),
  })
  .strict() satisfies z.ZodType<ChatRequest>;

export function chatRoutes(chatService: ChatService): Router {
  const router = Router();

  router.post('/chat', async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw Errors.validation('Invalid request.', parsed.error.issues.map((i) => i.message));
    }
    const result = await chatService.ask(parsed.data.question);
    sendSuccess(res, result);
  });

  return router;
}
