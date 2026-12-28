import { z } from 'zod';

/** What is wrong with an input, in one line for the model. */
export const zodText = (error: unknown): string =>
  error instanceof z.ZodError
    ? error.issues
        .map((issue) =>
          issue.path.length
            ? `${issue.path.join('.')}: ${issue.message}`
            : issue.message,
        )
        .join('; ')
    : error instanceof Error
      ? error.message
      : 'The arguments are not valid.';
