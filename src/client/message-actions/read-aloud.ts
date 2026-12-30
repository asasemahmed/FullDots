// Reads a reply aloud with a voice of the computer. Some browsers also list voices that send the text to
// a company; those are never used.
import { useEffect, useState } from 'react';

const RTL_OR_OTHER: [RegExp, string][] = [
  [/\p{Script=Arabic}/u, 'ar'],
  [/\p{Script=Hebrew}/u, 'he'],
  [/\p{Script=Cyrillic}/u, 'ru'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  [/\p{Script=Hangul}/u, 'ko'],
  [/\p{Script=Han}/u, 'zh'],
  [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Greek}/u, 'el'],
];

/** Markdown as somebody would say it. */
export const spokenText = (markdown: string): string =>
  markdown
    .replace(/^[ \t]*(`{3,}|~{3,})[\s\S]*?(^[ \t]*\1[ \t]*$|$(?![\s\S]))/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*([#>]+|[-*+]|\|?[ \t]*:?-{3,}.*)[ \t]*/gm, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`~|]+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

/** A voice on this computer for the text: by its letters, else in the language of the browser. */
export function voiceFor(
  text: string,
  voices: readonly SpeechSynthesisVoice[],
  language: string,
): SpeechSynthesisVoice | undefined {
  const byLetters = RTL_OR_OTHER.find(([letters]) => letters.test(text))?.[1];
  const wanted = byLetters ?? language.slice(0, 2);
  const local = voices.filter((voice) => voice.localService);
  return (
    local.find((voice) => voice.lang.toLowerCase().startsWith(wanted)) ??
    // Latin letters are readable with any voice for them; Arabic with an English one is silence.
    (byLetters ? undefined : local.find((voice) => voice.lang.startsWith('en')))
  );
}

/** Undefined where the browser cannot speak. */
export function useReadAloud(onError: (text: string) => void) {
  const [reading, setReading] = useState<string>();
  const speech =
    typeof window === 'undefined' ? undefined : window.speechSynthesis;
  // Another chat is quiet.
  useEffect(() => () => speech?.cancel(), [speech]);
  if (!speech) return undefined;
  const toggle = (messageId: string, markdown: string) => {
    speech.cancel();
    if (reading === messageId) {
      setReading(undefined);
      return;
    }
    const text = spokenText(markdown);
    const voice = voiceFor(text, speech.getVoices(), navigator.language);
    if (!voice) {
      setReading(undefined);
      onError(
        'This computer has no voice for the language of this message. You can add one in the settings of your system.',
      );
      return;
    }
    setReading(messageId);
    // In parts: browsers stop in the middle of a long one.
    const parts = text.split('\n').filter(Boolean);
    parts.forEach((part, index) => {
      const words = new SpeechSynthesisUtterance(part);
      words.voice = voice;
      words.lang = voice.lang;
      if (index === parts.length - 1)
        words.onend = () =>
          setReading((now) => (now === messageId ? undefined : now));
      speech.speak(words);
    });
  };
  return { reading, toggle };
}
