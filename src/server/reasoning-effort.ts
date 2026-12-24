// Sends the reasoning effort of a Dot in the form its provider takes, and nothing where there is none.
import {
  effortNames,
  type ReasoningEffort,
} from '../shared/reasoning-effort.js';
import type { ResolvedModel } from './model-providers.js';
import { httpErrorText } from './provider-error.js';

/** What a provider says when a model does not take the setting, or not this level of it. */
const ABOUT_EFFORT = /reasoning|effort|thinking/i;

export function withReasoningEffort(
  resolved: ResolvedModel,
  effort: ReasoningEffort | null | undefined,
): ResolvedModel {
  const field = resolved.preset.effortField;
  if (!effort || !field) return resolved;
  const setting = {
    [field]: field === 'reasoning' ? { effort } : effort,
  };
  return {
    ...resolved,
    fetch: async (input, init = {}) => {
      const request = JSON.parse(String(init.body)) as object;
      const response = await resolved.fetch(input, {
        ...init,
        body: JSON.stringify({ ...request, ...setting }),
      });
      if (![400, 422].includes(response.status)) return response;
      const why = await httpErrorText(response.clone());
      if (!ABOUT_EFFORT.test(why)) return response;
      return Response.json(
        {
          error: {
            message: `${resolved.model} did not accept the thinking effort “${effortNames[effort]}”. Choose another one or “Model default” in the settings of this Dot. ${resolved.providerName} said: ${why}`,
          },
        },
        { status: response.status },
      );
    },
  };
}
