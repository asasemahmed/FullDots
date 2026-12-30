// What a model thought before it called a tool, encrypted by OpenAI. The Responses API wants it back with
// the result, or the model has to think it through again. FullDots cannot read it, keeps it for one turn
// and never saves it.
export interface ReasoningItem {
  type: 'reasoning';
  id: string;
  summary: unknown[];
  encrypted_content: string;
}

export class Reasoning {
  private readonly byCall = new Map<string, ReasoningItem[]>();

  /** What came just before this tool call. */
  before(callId: string): readonly ReasoningItem[] {
    return this.byCall.get(callId) ?? [];
  }

  keep(callId: string, items: ReasoningItem[]) {
    if (items.length) this.byCall.set(callId, items);
  }
}
