// What asks in every mode, also "off" and Full access: paying and deleting. Both sides, because a needless
// question is a fault as well.
import { describe, expect, it } from 'vitest';
import {
  categoriesOf,
  classify,
  type ClassifyInput,
} from '../src/server/approvals.js';

const shell = (command: string): ClassifyInput => ({
  tool: 'computer_exec',
  args: { command },
});
const control = (name: string): ClassifyInput => ({
  tool: 'computer_click',
  args: {},
  element: { role: 'button', name },
});
const tool = (
  name: string,
  args: Record<string, unknown> = {},
  mcp: Partial<NonNullable<ClassifyInput['mcp']>> = {},
): ClassifyInput => ({
  tool: `mcp__service__${name}`,
  args,
  mcp: { readOnly: false, destructive: false, name, ...mcp },
});
/** Which of the two an action is; both of them ask in every mode. */
const costly = (action: ClassifyInput) =>
  categoriesOf(action).filter((category) =>
    ['spend_money', 'delete_things'].includes(category),
  );
const asksWhenOff = (action: ClassifyInput) => classify(action, 'off').gated;

describe('shell commands', () => {
  it.each([
    'gh repo delete owner/app --yes',
    'gh release delete v1',
    'gh api -X DELETE repos/owner/app',
    'aws s3 rm s3://bucket/key --recursive',
    'aws s3 rb s3://bucket --force',
    'aws --profile prod s3 rm s3://bucket/key',
    'aws s3 sync . s3://bucket --delete',
    'aws ec2 terminate-instances --instance-ids i-1',
    'aws cloudformation delete-stack --stack-name app',
    'gcloud projects delete my-project',
    'gcloud compute instances delete vm-1 --quiet',
    'gsutil rm gs://bucket/file',
    'az group delete --name rg',
    'kubectl delete pod web-1',
    'kubectl -n prod delete deployment web',
    'helm uninstall web',
    'terraform destroy -auto-approve',
    'terraform apply -destroy',
    'docker rm web',
    'docker rmi app:1',
    'docker volume rm data',
    'docker system prune -af',
    'docker compose down -v',
    'heroku apps:destroy web --confirm web',
    'vercel remove app --yes',
    'netlify sites:delete',
    'fly apps destroy web',
    'npm unpublish pkg@1.0.0',
    'git push --delete origin feature',
    'git push origin --delete feature',
    'git push origin :feature',
    'git push --mirror backup',
    'git -C repo push -d origin feature',
    'redis-cli FLUSHALL',
    'redis-cli -h cache flushdb',
    'echo FLUSHALL | redis-cli',
    'psql -c "DROP TABLE users"',
    "psql app -c 'truncate table logs'",
    'mysql -u root -e "DELETE FROM users WHERE id=1"',
    'sqlite3 app.db "drop table if exists t"',
    'echo "DROP DATABASE app" | psql',
    'mongosh app --eval "db.users.drop()"',
    'mongosh --eval "db.users.deleteMany({})"',
    'docker exec db psql -U app -c "DROP TABLE users"',
    'psql <<EOF\nDELETE FROM users;\nEOF',
    'dropdb app',
    'curl -X DELETE https://api.example.com/items/1',
    'curl --request DELETE "https://api.example.com/items/1"',
    'cd app && kubectl delete -f k8s.yaml',
    'sudo docker rm web',
    'kubectl get pods -o name | xargs kubectl delete',
    "bash -c 'terraform destroy'",
    'ssh host rm -rf /var/www',
    'rclone purge remote:backup',
    'crontab -r',
  ])('%s deletes, and asks', (command) => {
    expect(costly(shell(command))).toEqual(['delete_things']);
    expect(asksWhenOff(shell(command))).toBe(true);
  });

  it.each([
    'curl https://api.stripe.com/v1/charges -u key: -d amount=500',
    'curl -X POST "https://api-m.paypal.com/v2/checkout/orders"',
    'curl --json @pay.json https://api.mollie.com/v2/payments',
    'wget --post-data=a=1 https://api.razorpay.com/v1/payments',
    'KEY=1 curl -d amount=1 https://api.wise.com/v1/transfers',
    'stripe payment_intents create --amount=500',
  ])('%s pays, and asks', (command) => {
    expect(costly(shell(command))).toEqual(['spend_money']);
    expect(asksWhenOff(shell(command))).toBe(true);
  });

  it.each([
    'gh repo view owner/app',
    'gh issue list --search delete',
    'gh search issues delete',
    'gh pr create --title "Delete old code"',
    'aws s3 ls s3://bucket',
    'aws s3 cp file s3://bucket/delete-me.txt',
    'aws s3 sync . s3://bucket',
    'gcloud projects list',
    'az group list',
    'kubectl get pods',
    'kubectl logs delete-worker-1',
    'kubectl apply -f delete.yaml',
    'helm list',
    'terraform plan -destroy',
    'terraform apply',
    'docker run --rm app npm test',
    'docker ps',
    'docker compose down',
    'heroku logs --tail',
    'vercel deploy',
    'fly status',
    'npm remove lodash',
    'npm uninstall lodash',
    'npm run delete-cache',
    'git push origin main',
    'git push -u origin feature',
    'git push origin HEAD:refs/heads/feature',
    'git branch',
    'redis-cli get key',
    'psql -c "SELECT * FROM users"',
    'psql -c "INSERT INTO t VALUES (1)"',
    'grep -rn "DROP TABLE" migrations',
    'cat drop.sql',
    'echo "delete from the list" >> notes.md',
    'curl https://api.stripe.com/v1/charges',
    'curl https://docs.stripe.com/payments',
    'curl -d a=1 https://api.example.com/items',
    'curl -X DELETE http://localhost:3000/items/1',
    'open https://api.stripe.com.example.com',
    'stripe charges list',
    'stripe products create --name=Book',
    'rsync -a src/ dst/',
    'crontab -l',
  ])('%s runs without a question', (command) => {
    expect(costly(shell(command))).toEqual([]);
    expect(asksWhenOff(shell(command))).toBe(false);
  });

  it('are read in no time, however long they are', () => {
    const started = Date.now();
    for (const part of [
      'git push ',
      'curl -X ',
      'aws s3 sync ',
      'docker down ',
      'gh a ',
      'psql drop ',
    ])
      categoriesOf(shell(part.repeat(900)));
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('tools of connectors', () => {
  it.each([
    'subscribe',
    'create_subscription',
    'cancel_subscription',
    'updateSubscription',
    'book_flight',
    'create_booking',
    'upgrade_plan',
    'invoice_pay',
    'pay-invoice',
    'reserve_table',
    'send_money',
    'sendMoney',
    'wire_funds',
    'transfer_all_funds',
    'create_payout',
    'send_payout',
    'withdraw_funds',
    'withdraw',
    'request_withdrawal',
    'place_trade',
    'execute_market_trade',
    'place_bid',
    'top_up',
    'topup_wallet',
    'add_funds',
    'send_transaction',
  ])('%s spends money, and asks', (name) => {
    expect(costly(tool(name))).toEqual(['spend_money']);
    expect(asksWhenOff(tool(name))).toBe(true);
  });

  it.each(['drop_table', 'truncate_table', 'archive_all', 'dropDatabase'])(
    '%s deletes, and asks',
    (name) => {
      expect(costly(tool(name))).toEqual(['delete_things']);
      expect(asksWhenOff(tool(name))).toBe(true);
    },
  );

  it.each([
    ['execute_sql', { query: 'DROP TABLE users' }],
    ['execute_sql', { sql: 'delete from users where id = 1' }],
    ['run_sql', { statements: ['select 1', 'TRUNCATE logs'] }],
    ['query', { sql: 'WITH old AS (SELECT 1) DELETE FROM t' }],
    ['read_query', { query: 'drop view v' }],
    ['run', { sql: 'DROP SCHEMA app CASCADE' }],
    ['execute_sql', { query: "DO $$ BEGIN EXECUTE 'DROP TABLE t'; END $$" }],
  ])('%s with %o deletes, and asks', (name, args) => {
    expect(costly(tool(name, args))).toEqual(['delete_things']);
    expect(asksWhenOff(tool(name, args))).toBe(true);
  });

  it('counts the same in a connected app', () => {
    const app = (slug: string, args = {}) =>
      costly({ tool: `composio__${slug}`, args });
    expect(app('STRIPE_CREATE_SUBSCRIPTION')).toEqual(['spend_money']);
    expect(app('SUPABASE_RUN_SQL_QUERY', { query: 'DROP TABLE t' })).toEqual([
      'delete_things',
    ]);
    expect(app('SUPABASE_RUN_SQL_QUERY', { query: 'SELECT 1' })).toEqual([]);
    expect(app('CALENDLY_LIST_BOOKINGS')).toEqual([]);
    expect(app('STRIPE_CREATE_PAYOUT')).toEqual(['spend_money']);
    expect(app('STRIPE_LIST_PAYOUTS')).toEqual([]);
  });

  it.each([
    ['list_bookings', {}, { readOnly: true }],
    ['list_bookings', {}, {}],
    ['get_subscription', {}, {}],
    ['find_book', {}, {}],
    ['search_books', {}, { readOnly: true }],
    ['subscribe_to_channel', {}, {}],
    ['create_webhook_subscription', {}, {}],
    ['add_bookmark', {}, {}],
    ['drag_and_drop', {}, {}],
    ['open_dropdown', {}, {}],
    ['archive_thread', {}, {}],
    ['list_payouts', {}, {}],
    ['get_payout', {}, {}],
    ['list_trades', {}, {}],
    ['withdraw_application', {}, {}],
    ['add_trade_show', {}, {}],
    ['list_top_upvoted', {}, {}],
    ['create_fundraiser', {}, {}],
    ['send_transaction_receipt', {}, {}],
    ['send_transactional_email', {}, {}],
    ['create_issue', { body: 'DROP TABLE fails with an error' }, {}],
    ['search_code', { query: 'drop table' }, {}],
    ['execute_sql', { query: 'SELECT * FROM users' }, {}],
    [
      'execute_sql',
      { query: "SELECT * FROM log WHERE t = 'drop table x'" },
      {},
    ],
    ['execute_sql', { query: 'UPDATE users SET name = 1' }, {}],
    ['query', { sql: 'DROP TABLE users' }, { readOnly: true }],
  ])('%s with %o and %o runs without a question', (name, args, mcp) => {
    expect(costly(tool(name, args, mcp))).toEqual([]);
    expect(asksWhenOff(tool(name, args, mcp))).toBe(false);
  });

  it('does what the owner pinned', () => {
    const pinned = tool('create_booking', {}, { category: 'write_files' });
    expect(asksWhenOff(pinned)).toBe(false);
  });
});

describe('buttons and links', () => {
  it.each([
    // English
    'Subscribe',
    'Subscribe now',
    'Book now',
    'Book a table',
    'Reserve',
    'Reserve a seat',
    'Withdraw',
    'Withdraw money',
    'Withdraw your funds',
    'Withdraw cash',
    'Send money',
    'Place bid',
    'Place your bid',
    'Top up',
    'Top-up',
    'Add funds',
    // German
    'Jetzt kaufen',
    'Zahlungspflichtig bestellen',
    'JETZT BEZAHLEN',
    'Zahlen',
    // French
    'Acheter',
    'Payer maintenant',
    'Commander',
    'Passer la commande',
    // Spanish
    'Comprar ahora',
    'Pagar',
    'Realizar pedido',
    // Italian
    'Acquista ora',
    'Paga ora',
    'Ordina',
    // Portuguese
    'Compre agora',
    'Finalizar compra',
    // Turkish
    'Satın al',
    'SATIN AL',
    'Öde',
    'Sipariş ver',
    'SİPARİŞ VER',
    // Arabic
    'اشتر الآن',
    'شراء',
    'ادفع الآن',
    'الدفع',
    'إتمام الطلب',
  ])('%s pays, and asks', (name) => {
    expect(costly(control(name))).toEqual(['spend_money']);
    expect(asksWhenOff(control(name))).toBe(true);
    // In the mode that asks about sensitive things too, as a risky click.
    expect(categoriesOf(control(name))).toContain('risky_clicks');
  });

  it.each([
    'Konto löschen',
    'LÖSCHEN',
    'Entfernen',
    'Supprimer',
    'Supprimer le compte',
    'Eliminar',
    'Borrar todo',
    'Quitar',
    'Elimina',
    'Cancella account',
    'Rimuovi',
    'Excluir',
    'Apagar conversa',
    'Remover',
    'Sil',
    'SİL',
    'Hesabı sil',
    'Kaldır',
    'حذف',
    'حذف الحساب',
    'احذف',
    'إزالة',
    'مسح الكل',
  ])('%s deletes, and asks', (name) => {
    expect(costly(control(name))).toEqual(['delete_things']);
    expect(asksWhenOff(control(name))).toBe(true);
  });

  it.each([
    'Search',
    'Next',
    'Facebook',
    'Book reviews',
    'The Jungle Book',
    'Bookmarks',
    'Federal Reserve',
    'Unsubscribe',
    'Withdraw application',
    'Withdraw consent',
    'Trade show',
    'Trade',
    'Sell',
    'Sell on our shop',
    'Upgrade to Pro',
    'Bidding rules',
    'Back to top',
    'Fundraisers',
    'Subscribe to our newsletter',
    'Subscribed',
    'Subscriptions',
    'Commander James',
    'Zahlen und Fakten',
    'Verkaufen lernen',
    'Einkaufen in Berlin',
    'Weiter',
    'Suivant',
    'Silent mode',
    'Silver',
    'Model',
    'Ordinary',
    'Ordina per prezzo',
    'Paganini',
    'Siguiente',
    'İleri',
    'Silindi mi',
    'Ödev',
    'التالي',
    'بحث',
    'طلبات الصداقة',
    'مسح الرمز',
  ])('%s is an ordinary click', (name) => {
    expect(costly(control(name))).toEqual([]);
    expect(asksWhenOff(control(name))).toBe(false);
  });

  it('are seen when Enter could press one of them', () => {
    const enter: ClassifyInput = {
      tool: 'computer_key',
      args: { key: 'Enter' },
      focus: { role: 'textbox', name: 'Menge' },
      latestElements: [{ role: 'button', name: 'Zahlungspflichtig bestellen' }],
    };
    expect(costly(enter)).toEqual(['spend_money']);
    expect(classify(enter, 'sensitive').gated).toBe(true);
  });
});
