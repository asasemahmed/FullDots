// The words that say what a message asks for. No model and no list of topics: the text is cut into words, and
// those that carry no meaning of their own are left out.

/** Later words are details, or text the owner pasted. */
const WORDS_MAX = 40;

// Without these, two questions that both begin with "Can you please help me write" would look the same.
const FUNCTION_WORDS = new Set(
  `write make create schreib schreibe schreiben mach mache machen erstell erstelle erstellen écris écrire faire crée
  créer escribe escribir haz hacer crea crear escreva escrever faça fazer crie criar scrivi scrivere fai fare creare
  schrijf schrijven maak maken اكتب اعمل 写 做 best way
  a about after all also am an and any are as at be been before but by can could did do does each following for
  from get give had has have hello help hey hi how i if in into is it its just let like make me my need no not
  now of on one or our out please should so some tell than thank thanks that the their them then there these
  they this those to up us use want was we were what when where which who why will with would you your
  aber als am an auch auf aus bei bin bis bitte da das dass dein dem den der des die diese diesen dieser dieses
  dir doch du ein eine einem einen einer es für gib hallo hat hilf ich ihr im in ist ja kann kannst können könntest
  mein meine meinem meinen meiner mich mir mit nach nicht noch nur oder ohne schon sein sich sie sind so soll um und
  uns unser vom von vor war was wenn wer werden wie wir wird zu zum zur über
  au aux avec bonjour ce ces cette comme dans de des donne du elle en est et eux fais il ils je la le les leur lui
  ma mais merci mes moi mon ne nos notre nous on ou où par pas peux plus pour pouvez pourrais qu que quel quelle qui
  sa se ses son sont sur ta te tes toi ton tu un une vos votre vous
  al algo como con cuál da dame de del el ella en eres es esta este estas estos favor gracias hay hola la las lo los
  me mi mis muy no nos o para pero por puede puedes que qué quiero se ser si sin sobre son su sus te tu un una y yo
  ao aos as com da das do dos e ela ele em essa esse eu foi isso mais meu minha na nas não nos olá os ou pela pelo
  pode por quero são sem seu sua também um uma você
  agli ai al alla che chi ciao come con cosa da dal dalla degli dei del della di e è gli grazie ho i il io le lo ma
  mi mia mio nel nella non o per perché più potresti puoi questa questo se si sono sul sulla ti tra tu un una uno
  aan als bij dan dat de deze die dit een en er graag had heb hebben heeft het hij hoe ik in is je jij jouw kan kun
  maar me met mij mijn naar niet nog of om ons onze ook op te tot uit van voor waar wat we wij wil worden zijn zo
  في من على إلى الى عن مع هذا هذه ذلك التي الذي ما ماذا هل كيف لي لك أن ان أنا انا أنت انت هو هي و أو او لا كل
  的 了 是 我 你 您 他 她 它 在 和 与 请 把 这 那 个 一 帮 帮我 给 吗 呢 有 不 就 也 都 要 会 能 可以 一个 这个 那个 什么 怎么 如何`.split(
    /\s+/,
  ),
);
/** Endings, particles and forms of "to do" in Japanese. */
const HIRAGANA = /^\p{Script=Hiragana}+$/u;
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

/** "emails" and "email", "Rechnungen" and "Rechnung" count as one word. */
const stem = (word: string) =>
  UNSPACED.test(word) ? word : word.replace(/(?<=\p{L}{4})s$/u, '').slice(0, 6);

function meaningful(text: string): Set<string> {
  const words = [...segmenter.segment(text.normalize('NFKC').toLowerCase())]
    .filter(({ isWordLike }) => isWordLike)
    .slice(0, WORDS_MAX)
    .map(({ segment }) => segment);
  return new Set(
    words
      .filter(
        (word) =>
          /\p{L}/u.test(word) &&
          !FUNCTION_WORDS.has(word) &&
          !HIRAGANA.test(word),
      )
      .map(stem),
  );
}

export interface Request {
  /** The request itself. A text that was pasted below it is left out. */
  text: string;
  words: ReadonlySet<string>;
}

/** What a message asks for; undefined when it is too short to compare, such as "Hello". */
export function requestIn(message: string): Request | undefined {
  const text = message.replace(/https?:\/\/\S+/g, ' ').trim();
  const [first = ''] = text.split(/\n\s*\n/);
  for (const part of [first, text]) {
    const words = meaningful(part);
    if (words.size > 1) return { text: part.trim(), words };
  }
  return undefined;
}

/** Whether a request asks for this: its details may differ, but not be most of it. */
export function isAbout(
  request: ReadonlySet<string>,
  subject: ReadonlySet<string>,
): boolean {
  let shared = 0;
  for (const word of request) if (subject.has(word)) shared++;
  return (
    shared > 1 && shared >= request.size * 0.4 && shared >= subject.size * 0.5
  );
}
