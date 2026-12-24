// Whether a model runs on the owner's own computers. FullDots can only look at the address and the name;
// what a server there does with a text is up to the owner.
import { isCloudModel, type FileReader } from '../../shared/file-reader.js';
import {
  onOwnNetwork,
  type ModelProviderRegistry,
} from '../model-providers.js';

/** Why a model may not read private files; undefined when it may. */
export function whyNotLocal(
  models: Pick<ModelProviderRegistry, 'get'>,
  { providerId, model }: FileReader,
): string | undefined {
  const provider = models.get(providerId);
  if (!provider?.enabled)
    return 'The provider of the local model is gone or turned off.';
  if (!onOwnNetwork(provider.baseUrl))
    return `${provider.name} does not run on your own computer or network.`;
  if (isCloudModel(model))
    return `${model} runs in Ollama’s cloud, not on your computer.`;
  return undefined;
}
