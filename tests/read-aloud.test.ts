import { expect, it } from 'vitest';
import { spokenText, voiceFor } from '../src/client/message-actions/read-aloud';

it('says the words of a reply and not its marks', () => {
  expect(
    spokenText(
      '## Plan\n\n- **One** [page](https://a.example)\n- `two`\n\n```js\nlet a\n```\nhttps://b.example done',
    ),
  ).toBe('Plan\nOne page\ntwo\ndone');
});

it('takes only a voice on this computer that can read the letters', () => {
  const voice = (lang: string, localService = true) =>
    ({ lang, localService }) as SpeechSynthesisVoice;
  const voices = [voice('ar-EG', false), voice('en-US'), voice('de-DE')];
  expect(voiceFor('Hallo', voices, 'de-AT')).toBe(voices[2]);
  expect(voiceFor('Salut', voices, 'fr-FR')).toBe(voices[1]);
  expect(voiceFor('مرحبا', voices, 'en-US')).toBeUndefined();
});
