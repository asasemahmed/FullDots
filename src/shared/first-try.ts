// Things the owner wants to stay good at. A Dot asks for their own try first, and then helps with it.

export const TOPICS_MAX = 10;
export const TOPIC_MAX = 60;

/** The tool a Dot asks with. */
export const ASK_FOR_TRY = 'ask_for_first_try';
/** What the owner sends instead of a try. */
export const JUST_DO_IT = 'Just do it.';

/** The topics in a line such as "pricing, writing offers". */
export function readTopics(text: string): string[] {
  const topics = text
    .split(/[,;\n]/)
    .map((topic) => topic.replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX))
    .filter(Boolean);
  const seen = new Set<string>();
  return topics
    .filter((topic) => {
      const key = topic.toLowerCase();
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, TOPICS_MAX);
}
