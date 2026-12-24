// Changes the replies of a model on their way from the provider to the model library.

/**
 * Puts what `change` returns in place of each JSON object of an event stream: none, one or several.
 * Everything else in the stream (names of events, comments) is left out.
 */
export function changeEvents(
  body: ReadableStream<Uint8Array>,
  change: (data: unknown) => unknown[],
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let rest = '';
  const read = (
    text: string,
    out: TransformStreamDefaultController<Uint8Array>,
  ) => {
    const lines = (rest + text).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data.startsWith('{')) continue;
      for (const changed of change(JSON.parse(data)))
        out.enqueue(encoder.encode(`data: ${JSON.stringify(changed)}\n\n`));
    }
  };
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (bytes, out) =>
        read(decoder.decode(bytes, { stream: true }), out),
      flush: (out) => {
        read(`${decoder.decode()}\n`, out);
        out.enqueue(encoder.encode('data: [DONE]\n\n'));
      },
    }),
  );
}
