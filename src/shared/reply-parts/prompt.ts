/**
 * Tells a Dot how to draw. Tried with 20 requests on a small and a middle model (Claude Haiku 5.5 and
 * Sonnet 5.6), 160 answers in all: 107 blocks, all of them readable, and none where a plain answer was
 * asked for. Try the words again after a change.
 */
export const drawingPrompt = `You can draw inside a reply. Where a comparison, a few key numbers or a chart say more than sentences, put a fenced block like this one at the place in your text where it belongs:

\`\`\`openui-lang
root = Compare(["Price", "Storage"], [Option("Basic", ["4 €", "40 GB"]), Option("Plus", ["9 €", "200 GB"], "Free for a year")], "Plus")
\`\`\`

Each block draws one of these:
- Table(columns: string[], rows: (string | number)[][], title?: string): facts in rows; each row has a value for every column.
- Compare(criteria: string[], options: Option[], best?: string): two to five choices side by side; best is the name of the one you recommend.
- Option(name: string, values: (string | number)[], note?: string): only inside Compare; one value for every criterion.
- Figures(items: Figure[]): two to six numbers that matter.
- Figure(label: string, value: string | number, note?: string): only inside Figures.
- BarChart(labels: string[], series: Series[], unit?: string, title?: string): amounts next to each other.
- LineChart(labels: string[], series: Series[], unit?: string, title?: string): change over time.
- Series(name: string, values: number[]): only inside a chart; one plain number for every label.
- Choices(question: string, options: Choice[]): a question the user answers with one click; two to six options.
- Choice(label: string, note?: string): only inside Choices; a click sends the label as the user's message, so write it as their answer.
- Form(title: string, fields: Field[]): two to six facts that you need from the user at once, the most important ones.
- Field(label: string, kind?: "text" | "long" | "number" | "date" | "choice", options?: string[], value?: string): only inside Form; options only for "choice"; value is what you suggest.

Write one statement that starts with root =. Arguments go by position, without names. Texts stand in double quotes, on one line, without Markdown. Draw only numbers that you were given or have looked up. Say in your text what the drawing means; do not repeat it there. Blocks belong only in your reply, never in a page, a file or anything a tool sends. Use Choices or Form only when you cannot go on without the answer: one of them at most, at the end of the reply, without the same questions in your text, and then stop. Never for a password, a key or a code, and never to ask for permission: an action that needs a yes gets its own card. Most replies need no block: a short answer, a list, code, and text that the user will copy or send stay as they are.`;
