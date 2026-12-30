// Changes the replies of a model on their way from the provider to the model library.

/**
 * Puts what `change` returns in place of each JSON object of an event stream: none, one or several.
 * Everything else in the stream (names of events, comments) is left out. `rest` is what comes at the end.
 */
export function changeEvents(
  body: ReadableStream<Uint8Array>,
  change: (data: unknown) => unknown[],
  rest: () => unknown[] = () => [],
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let unread = '';
  const send = (
    events: unknown[],
    out: TransformStreamDefaultController<Uint8Array>,
  ) => {
    for (const event of events)
      out.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };
  const read = (
    text: string,
    out: TransformStreamDefaultController<Uint8Array>,
  ) => {
    const lines = (unread + text).split('\n');
    unread = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (data.startsWith('{')) send(change(JSON.parse(data)), out);
    }
  };
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (bytes, out) =>
        read(decoder.decode(bytes, { stream: true }), out),
      flush: (out) => {
        read(`${decoder.decode()}\n`, out);
        send(rest(), out);
        out.enqueue(encoder.encode('data: [DONE]\n\n'));
      },
    }),
  );
}
