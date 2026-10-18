import assert from 'node:assert/strict';
import test from 'node:test';
import { EmailNotConfiguredError, EmailSendError, displayName, emailLayout, parseRecipients, sendEmail } from '../app/lib/email.ts';
import { hashToken, isTokenShape, linkState, newToken, proposalLinkView } from '../app/lib/share-links.ts';
import { serviceReportEmail } from '../app/lib/service-report-email.ts';

const email = { to: ['pat@example.com'], subject: 'Proposal P-2026-0001', html: '<p>Hi</p>', text: 'Hi', fromName: 'ClearLP', replyTo: 'office@clearlp.com', idempotencyKey: 'proposal-email/p1/abc' };
const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function withKey(fn) {
  return async () => {
    const before = { key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM_ADDRESS };
    process.env.RESEND_API_KEY = 're_test_key'; delete process.env.EMAIL_FROM_ADDRESS;
    try { await fn(); } finally {
      if (before.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = before.key;
      if (before.from !== undefined) process.env.EMAIL_FROM_ADDRESS = before.from;
    }
  };
}

test('sends from the shop name at the app domain, with reply-to and the idempotency key', withKey(async () => {
  const calls = [];
  const id = await sendEmail(email, async (url, init) => { calls.push({ url, init }); return reply(200, { id: 'em_1' }); });
  assert.equal(id, 'em_1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers['idempotency-key'], 'proposal-email/p1/abc');
  assert.equal(calls[0].init.headers.authorization, 'Bearer re_test_key');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.from, 'ClearLP <proposals@lowvoltstudio.com>');
  assert.equal(body.reply_to, 'office@clearlp.com');
  assert.deepEqual(body.to, ['pat@example.com']);
}));

test('retries 429 and 5xx with the same key, but not other errors', withKey(async () => {
  const keys = [];
  const statuses = [reply(429, { message: 'slow down' }, { 'retry-after': '0' }), reply(503, { message: 'busy' }), reply(200, { id: 'em_2' })];
  assert.equal(await sendEmail(email, async (_url, init) => { keys.push(init.headers['idempotency-key']); return statuses.shift(); }), 'em_2');
  assert.deepEqual(keys, Array(3).fill(email.idempotencyKey));

  let attempts = 0;
  await assert.rejects(sendEmail(email, async () => { attempts += 1; return reply(422, { message: 'Invalid `to` field.' }); }), (error) => error instanceof EmailSendError && /Invalid `to`/.test(error.message));
  assert.equal(attempts, 1);
}));

test('network errors are retried, then reported', withKey(async () => {
  let attempts = 0;
  await assert.rejects(sendEmail(email, async () => { attempts += 1; throw new TypeError('fetch failed'); }), /could not be reached/);
  assert.equal(attempts, 3);
}));

test('without the site secret nothing is sent', async () => {
  const before = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY;
  try { await assert.rejects(sendEmail(email, async () => assert.fail('should not call')), EmailNotConfiguredError); }
  finally { if (before !== undefined) process.env.RESEND_API_KEY = before; }
});

test('recipients and display names are cleaned', () => {
  assert.deepEqual(parseRecipients('Pat@Example.com, sam@example.com; pat@example.com'), ['pat@example.com', 'sam@example.com']);
  assert.equal(parseRecipients('not-an-email'), null);
  assert.equal(parseRecipients(''), null);
  assert.equal(parseRecipients(Array(6).fill('a@b.co').map((v, i) => `${i}${v}`), 5), null);
  assert.equal(displayName('Clear <LP> "Inc"\n'), 'Clear LP Inc');
  assert.equal(displayName('  '), 'LowVolt Studio');
});

test('email HTML escapes shop and customer text', () => {
  const { html, text } = emailLayout({ company: 'A&B <Security>', accent: 'red;x', heading: 'Hi', message: 'Line <b>one</b>\n\nTwo', button: { label: 'Open', url: 'https://x.test/p/a"b' } });
  assert.match(html, /A&amp;B &lt;Security&gt;/);
  assert.doesNotMatch(html, /<b>one<\/b>/);
  assert.match(html, /#0a3153/);
  assert.match(html, /href="https:\/\/x\.test\/p\/a&quot;b"/);
  assert.match(text, /Open: https:\/\/x\.test\/p\/a"b/);
});

test('link tokens are long, random, URL safe, and only their hash is stored', async () => {
  const a = newToken(), b = newToken();
  assert.ok(isTokenShape(a) && isTokenShape(b));
  assert.notEqual(a, b);
  assert.equal(isTokenShape('short'), false);
  assert.equal(isTokenShape(`${a.slice(0, 42)}/`), false);
  const hash = await hashToken(a);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await hashToken(a));
  assert.notEqual(hash, await hashToken(b));
});

test('a link can approve only the revision it was sent for, while it is still sent and not expired', () => {
  const now = 1_000_000;
  const link = { revision: 2, expiresAt: now + 1, revokedAt: null };
  assert.equal(linkState(link, now), 'ok');
  assert.equal(linkState({ ...link, expiresAt: now }, now), 'expired');
  assert.equal(linkState({ ...link, revokedAt: 5 }, now), 'revoked');
  assert.equal(proposalLinkView(link, { status: 'SENT', revision: 2 }, now), 'open');
  assert.equal(proposalLinkView({ ...link, expiresAt: now - 1 }, { status: 'SENT', revision: 2 }, now), 'expired');
  assert.equal(proposalLinkView(link, { status: 'APPROVED', revision: 2 }, now), 'approved');
  assert.equal(proposalLinkView(link, { status: 'DRAFT', revision: 3 }, now), 'replaced');
  assert.equal(proposalLinkView(link, { status: 'DECLINED', revision: 2 }, now), 'closed');
  assert.equal(proposalLinkView(link, { status: 'EXPIRED', revision: 2 }, now), 'closed');
  assert.equal(proposalLinkView(link, null, now), 'unavailable');
});

test('the service report email lists the work and only shows charges when given', () => {
  const ticket = { number: 'S-2026-0004', title: 'Camera offline', problem: 'Lobby cam down', resolution: 'Replaced PoE injector', status: 'COMPLETED', billing: 'BILLABLE', scheduledDate: '2026-10-16', deviceLabel: 'CAM-3', parts: [{ id: 'a', name: 'PoE injector', qty: 1, unitPrice: 40 }], time: [], returnReason: '', returnDate: null };
  const base = { company: 'ClearLP', accent: '#0a3153', ticket, customerName: 'Acme', contactName: 'Pat Lee, Facilities', site: 'HQ', hours: 1.5, signature: { signerName: 'Pat Lee', signedAt: Date.UTC(2026, 9, 16, 18) } };
  const withPrices = serviceReportEmail({ ...base, totals: { parts: 40, labor: 135, trip: 0, total: 175 } });
  assert.equal(withPrices.subject, 'Service report S-2026-0004 from ClearLP: Camera offline');
  assert.match(withPrices.text, /Hi Pat Lee,/);
  assert.match(withPrices.text, /Replaced PoE injector/);
  assert.match(withPrices.text, /1 × PoE injector/);
  assert.match(withPrices.text, /Signed by Pat Lee/);
  assert.match(withPrices.text, /Total: \$175\.00/);
  const noPrices = serviceReportEmail({ ...base, totals: null });
  assert.doesNotMatch(noPrices.text, /\$/);
  const warranty = serviceReportEmail({ ...base, ticket: { ...ticket, billing: 'WARRANTY' }, totals: null });
  assert.match(warranty.text, /Warranty, no charge/);
});
