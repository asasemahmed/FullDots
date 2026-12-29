// HEURISTIC words and commands that pay, book or delete. The approval mode "off" and Full access still ask
// before these, so a miss here is an action nobody was asked about, and a false alarm is a needless question.
// The words apply to what an action is called; what a script does inside, nobody can see from here.
import type { RuleCategory } from '../shared/rules.js';

/** `\b` knows only ASCII letters, so "löschen" and "حذف" need another end of a word. */
const words = (...all: string[]) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${all.join('|')})(?![\\p{L}\\p{N}\\p{M}])`,
    'iu',
  );

/** What buttons and links that spend money are called, in English and in eight other forms of it. */
const PAY_CONTROLS = words(
  // English. "Federal Reserve" and "Book reviews" are links to read.
  'subscribe(?!.*(?:newsletter|updates|e-?mail|rss|feed|channel|podcast|calendar))',
  '^book$',
  'book (?:now|it|online|this|your|my|(?:an? )?(?:flight|hotel|room|table|tickets?|appointment|trip|stay|seat|ride|tour))',
  '^reserve$',
  'reserve (?:now|it|online|this|your|my|an?|(?:a )?(?:table|room|seat|spot))',
  // One can withdraw an application too. "Sell", "Trade" and "Upgrade" are mostly links to a page.
  'send money',
  '^withdraw$',
  'withdraw (?:(?:your|my|all|the) )?(?:money|funds|cash)',
  'place (?:(?:a|my|your) )?bid',
  'top[ -]?up',
  'add funds',
  // German. "Zahlen und Fakten" are numbers.
  'kaufen',
  'kauf abschließen',
  'bezahlen',
  '^zahlen$',
  'jetzt zahlen',
  'zahlen mit',
  'bestellen',
  'bestellung aufgeben',
  '(?:zahlungs|kosten)pflichtig',
  // French. A commander and a payer are English words too.
  'acheter',
  '^payer$',
  'payer (?:maintenant|avec|par|en|la|le|ma|mon)',
  '^commander$',
  'commander (?:maintenant|et|ce|cet|cette|en|la|le|les|ma|mon)',
  '(?:passer|valider|confirmer) (?:la |ma |votre )?commande',
  // Spanish and Portuguese.
  'comprar',
  'compr[ae] (?:ahora|ya|agora|já)',
  '(?:finalizar|realizar|completar) (?:la |a )?compra',
  'pagar',
  'pague agora',
  '(?:realizar|hacer|tramitar|finalizar|confirmar|fazer|concluir) (?:el |o )?pedido',
  'encomendar',
  // Italian.
  'acquista(?:re)?',
  'compra(?:re)? (?:ora|subito|adesso)',
  'paga(?:re)?',
  // "Ordina per" sorts a list.
  'ordina(?:re)?(?! per(?!\\p{L}))',
  // Turkish, where a capital i has a dot and a small one can have none.
  'sat[ıIi]n al',
  'öde',
  'ödeme yap',
  's[iİ]par[iİ]ş (?:ver|et)',
  's[iİ]par[iİ]ş[iİ] (?:ver|tamamla|onayla)',
  // Arabic.
  '(?:ال)?شراء',
  'اشتر[يِ]?',
  'ادفع',
  '(?:ال)?دفع',
  '(?:ال)?سداد',
  'اطلب',
  '(?:إتمام|اتمام|تأكيد|تاكيد|إرسال|ارسال) الطلب',
);

/** What buttons and links that delete are called. English is in CATEGORY_WORDS. */
const DELETE_CONTROLS = words(
  'löschen',
  'entfernen',
  'supprimer',
  'effacer',
  'retirer',
  'eliminar',
  'borrar',
  'quitar',
  'suprimir',
  'elimina(?:re)?',
  'cancella(?:re)?',
  'rimuov(?:i|ere)',
  'excluir',
  'apagar',
  'remover',
  's[iİ]l',
  'kald[ıIi]r',
  '(?:ال)?حذف',
  'احذف',
  '(?:إ|ا)زالة',
  '(?:أ|ا)زل',
  // On its own it can also mean to scan a code.
  '^مسح$',
  '(?:ا)?مسح (?:الكل|الملف|البيانات|الرسالة|المحادثة|السجل)',
);

/** The categories of a button, a link or a field by its name, besides those of CATEGORY_WORDS. */
export const controlCategories = (name: string): RuleCategory[] => [
  ...(PAY_CONTROLS.test(name.trim()) ? (['spend_money'] as const) : []),
  ...(DELETE_CONTROLS.test(name.trim()) ? (['delete_things'] as const) : []),
];

// ---- Tools of connectors ------------------------------------------------------------------------

/** Tools that begin with one of these bring something back, whatever else is in their name. */
const READING =
  /^(?:list|get|read|search|fetch|find|query|download)(?![\p{L}])/iu;
/** `words` is the name of a tool with a space between its words. */
export const startsReading = (words: string) => READING.test(words);

const BOOKS =
  /\b(?:book|booking|bookings|reserve|upgrade (?:the )?(?:plan|subscription|account|tier))\b/i;
const MOVES_MONEY = new RegExp(
  `\\b(?:${[
    '(?:send|wire|transfer) (?:\\w+ ){0,2}(?:money|funds)',
    'payouts?',
    // Nobody pays to take an application back.
    'withdraw(?:al|als|s)?(?! (?:\\w+ )?(?:application|request|consent|offer|candidate|submission|proposal|invitation))',
    '(?:place|execute) (?:\\w+ ){0,2}(?:bids?|trades?)',
    'top ?ups?',
    'add (?:\\w+ )?funds',
    // Mail about a transaction is only mail.
    'send (?:\\w+ )?transactions?(?! (?:e ?mail|mail|receipt|report|notification|alert))',
  ].join('|')})\\b`,
  'i',
);
const SUBSCRIBES = /\b(?:subscribe|subscription|subscriptions)\b/i;
/** One subscribes to these without paying. */
const FOR_FREE =
  /\b(?:webhook|event|topic|channel|push|pubsub|notification|calendar|feed|newsletter|thread|issue|resource)s?\b/i;
/** Not the drop of a drag and drop. */
const CLEARS = /(?<!\band )\bdrop\b|\btruncate\b|\barchive all\b/i;

/** The categories of a connector tool by its name, besides those of CATEGORY_WORDS. */
export function toolCategories(name: string): RuleCategory[] {
  if (startsReading(name)) return [];
  return [
    ...(BOOKS.test(name) ||
    MOVES_MONEY.test(name) ||
    (SUBSCRIBES.test(name) && !FOR_FREE.test(name))
      ? (['spend_money'] as const)
      : []),
    ...(CLEARS.test(name) ? (['delete_things'] as const) : []),
  ];
}

const SQL_DELETES =
  /\b(?:drop\s+(?:table|database|schema|view|materialized|index|column|type|role|user|function|trigger|sequence|extension|owned)\b|truncate\s+(?:table\s+)?["`[\w]|delete\s+from\b)/i;
const RUNS_SQL =
  /\b(?:sql|query|queries|statement|statements|execute|exec|database|db)\b/i;
const SQL_KEY = /^(?:sql|statements?)$/i;

function texts(value: unknown, depth = 0): string[] {
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object' || depth > 4) return [];
  return Object.values(value).flatMap((item) => texts(item, depth + 1));
}

/** Whether a tool that runs SQL gets some that deletes. A search for the words "drop table" does not. */
export function deletesBySql(name: string, args: Record<string, unknown>) {
  const all = RUNS_SQL.test(name) && !/^search\b/i.test(name);
  return Object.entries(args).some(
    ([key, value]) =>
      (all || SQL_KEY.test(key)) &&
      texts(value).some((text) =>
        SQL_DELETES.test(
          // What stands in quotes is data, unless the statement runs that too.
          /\bexecute\b/i.test(text)
            ? text
            : text.replace(/'(?:[^']|'')*'/g, "''"),
        ),
      ),
  );
}

// ---- Shell commands -----------------------------------------------------------------------------

/** The end of a word of a command: `delete-worker` is not `delete`. */
const END = '(?=\\s|$)';
const run = (program: string, rest: string) =>
  new RegExp(`^(?:${program})(?=\\s).*?\\s(?:${rest})${END}`, 'i');

/** Commands of known programs that delete something, also on other machines. */
export const DELETE_PROGRAMS: RegExp[] = [
  // The second word of `gh` says what it does: `gh search issues delete` only looks.
  /^gh\s+(?:-\S+\s+)*[a-z][\w-]*\s+(?:delete|remove)(?=\s|$)/i,
  run('gh\\s+api', '(?:-X\\s*|--method[=\\s]\\s*)DELETE'),
  run('aws', 's3\\s+(?:rm|rb)|(?:delete|terminate|purge)-[\\w-]+'),
  /^aws\s+(?:-\S+\s+)*s3\s+sync\s.*\s--delete(?=\s|$)/i,
  run(
    'gcloud|gsutil|bq|az|doctl|hcloud|oci|eksctl',
    'delete|destroy|rm|rb|purge',
  ),
  run('kubectl|oc', 'delete'),
  run('helm', 'uninstall|delete'),
  // A plan to destroy destroys nothing.
  /^(?:terraform|tofu|terragrunt)(?=\s)(?!.*\splan(?=\s|$)).*?\s(?:-{0,2}destroy|state\s+rm)(?=\s|$)/i,
  run('pulumi|cdk|serverless|sls|sam', 'destroy|remove|delete|stack\\s+rm'),
  run('docker|podman|docker-compose', 'rm|rmi|prune'),
  /^(?:docker|podman|docker-compose)(?=\s).*?\sdown\s(?:.*\s)?(?:-v|--volumes)(?=\s|$)/i,
  run(
    'heroku|vercel|vc|netlify|ntl|fly|flyctl|railway|wrangler|firebase|supabase',
    '(?:[\\w-]+:)*(?:destroy|remove|rm|delete)|pg:reset',
  ),
  run('npm|pnpm|yarn', 'unpublish'),
  /^git\s(?:.*\s)?push\s(?:.*\s)?(?:--delete|-d|--mirror|--prune|:[^\s:]+)(?=\s|$)/,
  run('rclone', 'delete|deletefile|purge|rmdirs?'),
  run('s3cmd|mc', 'del|rm|rb'),
  run('rsync', '--delete(?:-\\w+)*'),
  run('crontab', '-r'),
  run('redis-cli', 'flushall|flushdb|del|unlink'),
  run('mysqladmin', 'drop'),
  /^(?:dropdb|dropuser)(?=\s)/i,
  // What another machine or a container is told to do.
  run('ssh|kubectl', 'rm|rmdir|unlink|shred'),
];

const DB_CLIENT =
  /(?:^|[\s;|&(`'"/])(?:psql|mysql|mariadb|sqlite3?|duckdb|sqlcmd|clickhouse-client|mongosh?|redis-cli)(?=\s|$)/i;
const DB_DELETES =
  /\bflush(?:all|db)\b|\.(?:drop|dropDatabase|dropIndexes|deleteMany|deleteOne|findOneAndDelete|remove)\(/i;

/** A database client that is told to delete, in its arguments, through a pipe or in the lines after it. */
export const deletesInDatabase = (command: string) =>
  DB_CLIENT.test(command) &&
  (SQL_DELETES.test(command) || DB_DELETES.test(command));

/** A `DELETE` to a web address. The Dot's own machine is where it tries out what it builds. */
export const deletesByWeb = (command: string) =>
  /(?:^|[\s;|&(`'"/])curl\s.*(?:-[A-Za-z]*X\s*|--request[=\s]\s*)["']?DELETE\b/is.test(
    command,
  ) &&
  !/\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?=[:/\s"']|$)/i.test(
    command,
  );

/** Services that move money when they are sent data. */
const PAYMENT_HOST =
  /\b(?:api\.stripe\.com|api(?:-m)?(?:\.sandbox)?\.paypal\.com|(?:api|connect)\.squareup\.com|(?:payments|api)\.(?:sandbox\.)?braintree(?:-api|gateway)\.com|[\w.-]+\.adyen(?:payments)?\.com|api\.mollie\.com|api\.paddle\.com|api\.lemonsqueezy\.com|api\.razorpay\.com|api\.checkout\.com|api(?:-na)?\.klarna\.com|api\.(?:wise|transferwise)\.com|api\.gocardless\.com|(?:b2b|merchant)\.revolut\.com|api\.coinbase\.com|api\.binance\.com|api\.kraken\.com|api\.iyzipay\.com|api\.moyasar\.com|api\.tap\.company|(?:secure|api)\.paytabs\.com)(?![\w-])/i;
export const atPaymentHost = (command: string) => PAYMENT_HOST.test(command);

/** What the options of the programs below that take a value are called. */
const WITH_VALUE =
  /^--(?:profile|region|endpoint-url|output|exclude|include|filter|project|config|namespace|context|container)$/;
/** Programs that copy to and from a place elsewhere, and how that place is written. */
const COPIES: [program: RegExp, elsewhere: RegExp][] = [
  [/^aws\s(?:.*\s)?s3\s+(?:cp|mv|sync)\s/i, /^s3:\/\//i],
  [/^gsutil\s(?:.*\s)?(?:cp|mv|rsync)\s/i, /^(?:gs|s3):\/\//i],
  [/^gcloud\s(?:.*\s)?storage\s+(?:cp|mv|rsync)\s/i, /^(?:gs|s3):\/\//i],
  [/^rclone\s(?:.*\s)?(?:copy|copyto|move|moveto|sync|bisync)\s/i, /^[\w.-]+:/],
  [/^(?:kubectl|oc)\s(?:.*\s)?cp\s/i, /^[\w./-]+:/],
];
/** True for a copy that goes elsewhere. One that comes from there takes nothing out. */
function uploads(command: string): boolean {
  return COPIES.some(([program, elsewhere]) => {
    const start = program.exec(command)?.[0].length;
    if (!start) return false;
    const [from = '', ...to] = command
      .slice(start)
      .split(/\s+/)
      .filter(
        (word, index, all) =>
          word && !/^-./.test(word) && !WITH_VALUE.test(all[index - 1] ?? ''),
      );
    return (
      to.some((word) => elsewhere.test(word)) ||
      // A place in quotes or in a variable cannot be read here.
      (!elsewhere.test(from) && /["'$]/.test(to[0] ?? ''))
    );
  });
}

/** Commands that can carry something to another machine. A push of git is in PUBLISH_EXEC. */
export const NETWORK_PROGRAMS: Pick<RegExp, 'test'>[] = [
  /^(?:curl|wget|ssh|scp|sftp|rsync|ftp|nc|ncat|netcat|telnet|socat|gh|https?)(?:\.exe)?(?=\s|$)/i,
  /^rclone\s(?:.*\s)?rcat(?=\s)/i,
  { test: uploads },
];

/** Commands of `gh` that show what others wrote. Those that only write something themselves do not. */
export const GITHUB_READS =
  /^gh\s+(?:(?:api|search)(?=\s|$)|(?:issue|pr|release|run|gist)\s+(?!(?:create|new|comment|close|reopen|edit|merge|ready|review|upload|delete|lock|unlock|pin|unpin|transfer|develop|checkout|co|rename|update-branch|rerun|cancel)(?=\s|$))\S)/i;

/** Commands of known programs that pay. */
export const SPEND_PROGRAMS: RegExp[] = [
  /^stripe\s+(?:-\S+\s+)*(?:charges|payment_intents|payouts|transfers|refunds|subscriptions|invoices|topups)\s+(?:create|confirm|capture|pay|finalize_invoice)(?=\s|$)/i,
];
