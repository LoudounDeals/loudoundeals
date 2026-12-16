import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, mkdtemp, copyFile, cp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {validate, googleMapsUrl} from './model.mjs';

const source = JSON.parse(await readFile('data/deals.json', 'utf8'));

test('source links reject executable, insecure, credential-bearing and malformed URLs', () => {
  for (const sourceUrl of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'http://example.com', '//example.com', 'not a URL', 'https://trusted.example@evil.example/', 'https://user:password@example.com/', 'https://example.com:8443/', {toString: () => 'https://example.com'}]) {
    const data = structuredClone(source);
    data.deals[0].sourceUrl = sourceUrl;
    assert.throws(() => validate(data), String(sourceUrl));
  }
});

test('map parameters cannot change the destination or inject new parameters', () => {
  const deal = {restaurant: '" onclick="alert(1)&query=evil#fragment', address: '<script>alert(1)</script>'};
  const url = new URL(googleMapsUrl(deal));
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/search/');
  assert.equal(url.hash, '');
  assert.deepEqual([...url.searchParams.keys()], ['api', 'query']);
  assert.equal(url.searchParams.get('query'), `${deal.restaurant}, ${deal.address}`);
});

test('production build escapes hostile text and attributes, protects embedded JSON and excludes internal evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'loudoundeals-security-'));
  try {
    for (const dir of ['src', 'scripts', 'data']) await mkdir(join(root, dir));
    for (const file of ['build.mjs', 'model.mjs', 'outbound.mjs']) await copyFile(new URL(file, import.meta.url), join(root, 'scripts', file));
    for (const file of ['index.html', 'app.mjs', 'style.css', 'brand.css', 'fonts.css', 'templates.js', 'templates.css', 'themes.css', 'images', 'fonts']) await cp(new URL('../src/' + file, import.meta.url), join(root, 'src', file), {recursive: true});
    const data = structuredClone(source);
    data.deals = [data.deals[0]];
    const deal = data.deals[0];
    delete deal.validThrough;
    deal.status = 'active';
    const payload = '</script><img src=x onerror="alert(1)">';
    for (const key of ['restaurant', 'address', 'title', 'priceLabel', 'timeLabel', 'terms']) deal[key] = payload;
    deal.title += " $& $$ $' $` ./app.mjs";
    deal.sourceUrl = 'https://example.com/?x=" onmouseover="alert(1)&y=<script>';
    deal.evidence = 'INTERNAL_EVIDENCE_SENTINEL';
    deal.internalNotes = {secret: 'PRIVATE_FIELD_SENTINEL'};
    await mkdir(join(root, 'dist', 'old'), {recursive: true});
    await writeFile(join(root, 'dist', '.env'), 'STALE_SECRET_SENTINEL');
    await writeFile(join(root, 'dist', 'old', 'report.json'), 'STALE_REPORT_SENTINEL');
    await writeFile(join(root, 'data', 'deals.json'), JSON.stringify(data));
    await writeFile(join(root, 'data', 'verification.json'), 'PRIVATE_RULES_SENTINEL');
    await writeFile(join(root, '.env'), 'SECRET_SENTINEL');
    const hosts = join(root, 'data', 'source-hosts.json');
    await writeFile(hosts, JSON.stringify(['other.example']));
    const blocked = spawnSync(process.execPath, ['scripts/build.mjs'], {cwd: root, encoding: 'utf8'});
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stderr, /hostname is not approved/);
    assert.equal(await readFile(join(root, 'dist', '.env'), 'utf8'), 'STALE_SECRET_SENTINEL');
    await writeFile(hosts, JSON.stringify(['example.com']));
    const result = spawnSync(process.execPath, ['scripts/build.mjs'], {cwd: root, env: {...process.env, FEATURE_THEME_SWITCHER: '', NODE_OPTIONS: ''}, encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    const html = await readFile(join(root, 'dist', 'index.html'), 'utf8');
    assert.match(html, /src="\.\/templates\.js\?v=[a-f0-9]{12}"/);
    assert.match(html, /href="\.\/themes\.css\?v=[a-f0-9]{12}"/);
    assert(!html.includes(payload));
    assert(html.includes('&lt;/script&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
    assert(html.includes('href="https://example.com/?x=&quot; onmouseover=&quot;alert(1)&amp;y=&lt;script&gt;"'));
    const embedded = html.match(/<script id="deal-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
    assert(!embedded.includes('<'));
    assert.equal(JSON.parse(embedded).deals[0].title, deal.title);
    for (const link of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert(link[0].includes('rel="noopener noreferrer"'));
    const publicData = await readFile(join(root, 'dist', 'deals.json'), 'utf8');
    assert(!publicData.includes('INTERNAL_EVIDENCE_SENTINEL'));
    assert(!html.includes('INTERNAL_EVIDENCE_SENTINEL'));
    assert(!publicData.includes('PRIVATE_FIELD_SENTINEL'));
    assert(!html.includes('PRIVATE_FIELD_SENTINEL'));
    assert.deepEqual((await readdir(join(root, 'dist'))).sort(), ['app.mjs', 'brand.css', 'deals.json', 'fonts', 'fonts.css', 'images', 'index.html', 'model.mjs', 'style.css', 'templates.css', 'templates.js', 'themes.css']);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('invalid public fields fail validation before publication', () => {
  for (const invalid of [
    {id: 123}, {id: 'a'.repeat(129)}, {days: [1, 1]}, {terms: '   '},
    {category: {private: true}}, {start: ['12:00']}, {end: false},
    {lastChecked: '2026-02-30'}, {validThrough: ['2026-12-31']},
    {validThrough: ''}, {title: 'a'.repeat(4097)},
    {sourceUrl: 'https://example.com/' + 'a'.repeat(2048)},
  ]) {
    assert.throws(() => validate({...source, deals: [{...source.deals[0], ...invalid}]}));
  }
  assert.throws(() => validate({...source, updatedAt: [source.updatedAt]}));
});

test('browser policy precedes resources and disallows inline scripts, embeds and form posts', async () => {
  const html = await readFile('src/index.html', 'utf8');
  const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(policy && policy.index < html.search(/<(script|link)\b/));
  const directives = policy[1].split(';').map(value => value.trim());
  for (const rule of ["default-src 'none'", "script-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
    assert.ok(directives.includes(rule), rule);
  }
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /name="query"[^>]*maxlength="200"/);
});

test('local preview serves scripts with nosniff and refuses links outside the build', async t => {
  const {serve} = await import('./serve.mjs');
  const {symlink} = await import('node:fs/promises');
  const {once} = await import('node:events');
  const root = await mkdtemp(join(tmpdir(), 'deals-preview-'));
  const dist = join(root, 'dist');
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(dist);
  await mkdir(join(root, 'dist-private'));
  await writeFile(join(root, 'dist-private', 'notes.json'), '{}');
  await symlink(join(root, 'dist-private'), join(dist, 'external'), 'junction');
  await writeFile(join(dist, 'templates.js'), '/* local */');
  const server = await serve(dist);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const script = await fetch(base + '/templates.js');
  assert.equal(script.status, 200);
  assert.equal(script.headers.get('content-type'), 'text/javascript');
  assert.equal(script.headers.get('x-content-type-options'), 'nosniff');
  for (const path of ['/external/notes.json', '/missing', '/%ZZ', '/..%2Fdist-private/notes.json']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 404);
    assert.equal(await res.text(), 'Not found');
  }
});
