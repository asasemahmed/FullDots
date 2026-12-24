// A Space whose files only a model on the owner's own computers may read. The model of a Dot asks it
// questions, and gets nothing but the answers.

export interface FileReader {
  providerId: string;
  model: string;
}

/** The tool a Dot asks with. */
export const ASK_SPACE_FILE = 'ask_space_file';

/** Ollama runs a model with this at the end of its name on its own servers, also through a local Ollama. */
export const isCloudModel = (model: string) =>
  /(^|[:-])cloud$/i.test(model.trim());
