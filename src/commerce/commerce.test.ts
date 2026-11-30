import { describe, expect, it } from 'vitest';
import { guessMapping, normPrice, parseCsv, parseFeed, rowToDraft, SAMPLE_CSV } from './csv';
import { catalogDiagnostics, metaItemErrors } from './diagnostics';
import { ingestFeed, nextRun, scheduleLabel } from './feeds';
import { checkCatalog, checkProduct, qualityOf, readiness } from './quality';
import { igLink, pickPartner, productBlock, sendChecks, windowOf } from './rules';
import { seed } from './seed';
import { emptyDb, keepMetaOnly } from './store';
import type { CommerceDb, Product } from './types';

const NOW = Date.parse('2026-11-27T05:00:00Z');
const db = seed(NOW);
const good = db.products.find((p) => p.sku === 'BRK-SHOE-AV-R')!;

describe('quality (FR-QUAL-01, -02)', () => {
  it('a complete product is valid', () => expect(qualityOf(checkProduct(good, 'IDR'))).toBe('valid'));
  it('Meta-mandatory gaps block; the rest warn', () => {
    const noImage = checkProduct({ ...good, imageUrl: '' }, 'IDR');
    expect(qualityOf(noImage)).toBe('invalid');
    const http = checkProduct({ ...good, imageUrl: 'http://cdn.example/x.jpg', mpn: '', gtin: '' }, 'IDR');
    expect(qualityOf(http)).toBe('warning');
    expect(http.map((i) => i.code)).toEqual(expect.arrayContaining(['image_not_https', 'identifier_missing']));
  });
  it('only what Meta Shops need blocks: description, brand, identifiers and variant fields are optional', () => {
    const bare = checkProduct({ ...good, description: '', brand: '', gtin: '', mpn: '', itemGroupId: '', size: '', color: '', gender: '', inventory: null }, 'IDR');
    expect(qualityOf(bare)).toBe('warning');
    expect(bare.map((i) => i.code)).toEqual(expect.arrayContaining(['description_missing', 'brand_missing']));
    for (const k of ['sku', 'title', 'price', 'link', 'imageUrl'] as const)
      expect(qualityOf(checkProduct({ ...good, [k]: '' }, 'IDR')), k).toBe('invalid');
    expect(qualityOf(checkProduct({ ...good, availability: '', condition: '' }, 'IDR'))).toBe('invalid');
  });
  it('flags bad price, wrong currency and unknown availability', () => {
    const codes = checkProduct({ ...good, price: '1.2jt', currency: 'USD', availability: 'ready' }, 'IDR').map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['price_invalid', 'currency_mismatch', 'availability_invalid']));
  });
  it('detects duplicate SKUs across the catalog, ignoring archived products', () => {
    const a = { ...good, id: 'a' }; const b = { ...good, id: 'b' }; const c = { ...good, id: 'c', archived: true };
    expect(checkCatalog([a, b], 'IDR').every((x) => x.issues.some((i) => i.code === 'sku_duplicate'))).toBe(true);
    expect(checkCatalog([a, c], 'IDR')[0].issues.some((i) => i.code === 'sku_duplicate')).toBe(false);
  });
  it('readiness counts warnings at 80 %', () => {
    const w = { ...good, id: 'w', sku: 'W', mpn: '', gtin: '' };
    const r = readiness(checkCatalog([good, w], 'IDR'));
    expect(r).toMatchObject({ valid: 1, warning: 1, ready: 2, score: 90 });
  });
});

describe('messaging rules (FR-MSG-01, -03, §7.1)', () => {
  const conv = (id: string) => db.conversations.find((c) => c.id === id)!;
  const cat = db.catalogs.find((c) => c.id === 'cat_parts')!;
  const ok = (id: string) => db.products.find((p) => p.id === id)!;
  it('the 24-hour window is counted from the last inbound message', () => {
    expect(windowOf(conv('cv_budi'), NOW).open).toBe(true);
    expect(windowOf(conv('cv_rina'), NOW).open).toBe(false);
    expect(windowOf(conv('cv_ferry'), NOW).humanAgent).toBe(true);
  });
  it('a single product inside the window passes every check', () => {
    const checks = sendChecks({ conn: db.connection, conversation: conv('cv_budi'), kind: 'single', products: [ok('cat_parts_p0')], catalog: cat, header: '', body: '', now: NOW });
    expect(checks.every((c) => c.ok)).toBe(true);
  });
  it('a closed window blocks, whatever else is right', () => {
    const checks = sendChecks({ conn: db.connection, conversation: conv('cv_rina'), kind: 'single', products: [ok('cat_parts_p0')], catalog: cat, header: '', body: '', now: NOW });
    expect(checks.find((c) => c.id === 'window')?.ok).toBe(false);
  });
  it('item limits: WhatsApp multi-product up to 30, Messenger/Instagram template up to 10', () => {
    const many = Array.from({ length: 11 }, () => ok('cat_parts_p0'));
    const ig = sendChecks({ conn: db.connection, conversation: conv('cv_dewi'), kind: 'template', products: many, catalog: cat, header: '', body: '', now: NOW });
    expect(ig.find((c) => c.id === 'items')?.ok).toBe(false);
    const wa = sendChecks({ conn: db.connection, conversation: conv('cv_budi'), kind: 'multi', products: many, catalog: cat, header: 'H', body: 'B', now: NOW });
    expect(wa.find((c) => c.id === 'items')?.ok).toBe(true);
  });
  it('an expired token blocks sending', () => {
    const conn = { ...db.connection, tokenExpiresAt: new Date(NOW - 1000).toISOString() };
    expect(sendChecks({ conn, conversation: conv('cv_budi'), kind: 'single', products: [ok('cat_parts_p0')], catalog: cat, header: '', body: '', now: NOW })[0].ok).toBe(false);
  });
  it('products not published, rejected, in review or from an unlinked catalog are not eligible', () => {
    const p = (sku: string) => db.products.find((x) => x.sku === sku)! as Product;
    expect(productBlock(p('FUEL-PMP-IN'), 'whatsapp', db.connection)).toMatch(/Not published/);
    expect(productBlock(p('WPR-SET-RS'), 'whatsapp', db.connection)).toMatch(/Rejected/);
    expect(productBlock(p('CLT-KIT-AG'), 'whatsapp', db.connection)).toMatch(/review/);
    expect(productBlock(p('BRK-SHOE-AV-R'), 'instagram', db.connection)).toMatch(/not linked/);
    expect(productBlock(p('BRK-SHOE-AV-R'), 'whatsapp', db.connection)).toBeNull();
  });
  it('Instagram: products turned off in Settings block Instagram only; older data without settings counts as on', () => {
    const args = { kind: 'template' as const, products: [ok('cat_parts_p0')], catalog: cat, header: '', body: '', now: NOW };
    const off = { ...db.connection, instagram: { ...db.connection.instagram!, products: false } };
    expect(sendChecks({ conn: off, conversation: conv('cv_reza'), ...args }).find((c) => c.id === 'channel')).toMatchObject({ ok: false, text: expect.stringMatching(/turned off in Settings/) });
    expect(sendChecks({ conn: off, conversation: conv('cv_budi'), ...args, kind: 'single' }).find((c) => c.id === 'channel')?.ok).toBe(true);
    expect(igLink({ ...db.connection, instagram: undefined })).toMatchObject({ dms: true, products: true });
    expect(igLink({ ...db.connection, assets: { ...db.connection.assets, instagram: null } })).toBeNull();
  });
});

describe('partner selection (FR-CHK-02, -06)', () => {
  it('first matching rule wins; an unavailable partner falls back to the next match', () => {
    const r = pickPartner(db.rules, db.partners, 'whatsapp', ['Accessories']);
    expect(r.partner?.id).toBe('pt_klik'); expect(r.fellBack?.id).toBe('pt_market');
    expect(pickPartner(db.rules, db.partners, 'instagram', ['Brakes']).partner?.id).toBe('pt_paynow');
  });
});

describe('CSV import (FR-CAT-03)', () => {
  it('parses quotes, guesses the mapping and normalises Indonesian prices', () => {
    const rows = parseCsv(SAMPLE_CSV);
    const map = guessMapping(rows[0]);
    expect(map.slice(0, 4)).toEqual(['sku', 'title', 'description', 'price']);
    expect(rowToDraft(rows[1], map, 'IDR')).toMatchObject({ sku: 'BRK-PAD-AV-F', price: '385000', attributes: [{ key: 'part_number', value: '04465-BZ170' }, { key: 'fitment', value: 'Toyota Avanza 2019-2024' }] });
    expect(normPrice('Rp 1.250.000')).toBe('1250000'); expect(normPrice('1,250,000.50')).toBe('1250000.50');
    expect(rowToDraft(['1.2jt'], ['price'], 'IDR').price).toBe('1.2jt'); // not guessed: stays invalid
  });
  it('reads semicolon files saved by Excel in Indonesian', () => expect(parseCsv('id;title\nA;"x;y"')).toEqual([['id', 'title'], ['A', 'x;y']]));
});

describe('Meta catalog model: variants and inventory', () => {
  const tee = (size: string, extra: Partial<Product> = {}): Product => ({ ...good, id: `t${size}`, sku: `0475-${size}`, itemGroupId: '0475', size, color: 'Black', gender: 'unisex', ...extra });
  it('variants of one item group pass; a variant without size, color or gender warns; identical variants warn', () => {
    expect(checkCatalog([tee('S'), tee('M'), tee('L')], 'IDR').every((x) => x.quality === 'valid')).toBe(true);
    const bare = checkCatalog([tee('S'), tee('', { color: '', gender: '' })], 'IDR')[1].issues.map((i) => i.code);
    expect(bare).toContain('variant_attrs_missing');
    expect(checkCatalog([tee('S'), tee('S', { id: 'x', sku: 'X' })], 'IDR')[0].issues.map((i) => i.code)).toContain('variant_duplicate');
  });
  it('inventory must be a whole number; 0 while in stock is a warning; an invalid gender blocks', () => {
    expect(qualityOf(checkProduct({ ...good, inventory: NaN }, 'IDR'))).toBe('invalid');
    expect(checkProduct({ ...good, inventory: 0 }, 'IDR').map((i) => i.code)).toContain('inventory_zero_in_stock');
    expect(qualityOf(checkProduct({ ...good, gender: 'kids' as never }, 'IDR'))).toBe('invalid');
  });
  it('the seed carries the Meta overview example: 0475 in S, M, L, grouped', () => {
    const g = db.products.filter((p) => p.itemGroupId === '0475');
    expect(g.map((p) => [p.sku, p.size, p.inventory])).toEqual([['0475-S', 'S', 35], ['0475-M', 'M', 125], ['0475-L', 'L', 12]]);
  });
});

describe('feed formats', () => {
  it('reads TSV, Meta-style "7.43 USD" prices and quantity_to_sell_on_facebook', () => {
    const rows = parseCsv('id\ttitle\tprice\titem_group_id\tsize\tquantity_to_sell_on_facebook\n0475-S\tT-Shirt\t7.43 USD\t0475\tS\t35');
    const d = rowToDraft(rows[1], guessMapping(rows[0]), 'IDR');
    expect(d).toMatchObject({ sku: '0475-S', price: '7.43', currency: 'USD', itemGroupId: '0475', size: 'S', inventory: 35 });
  });
  it('reads RSS and ATOM XML items with g: fields (g:id wins over the ATOM id)', () => {
    const rss = '<rss xmlns:g="http://base.google.com/ns/1.0"><channel><item><g:id>A1</g:id><title>Cap</title><g:price>10 USD</g:price></item></channel></rss>';
    const [rh, rr] = parseFeed(rss, 'rss_xml'); expect(Object.fromEntries(rh.map((h, i) => [h, rr[i]]))).toEqual({ id: 'A1', title: 'Cap', price: '10 USD' });
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:g="http://base.google.com/ns/1.0"><entry><id>tag:x</id><g:id>B2</g:id><summary>Nice</summary></entry></feed>';
    const [h, r] = parseFeed(atom, 'atom_xml'); expect(r[h.indexOf('id')]).toBe('B2'); expect(r[h.indexOf('description')]).toBe('Nice');
  });
});

describe('product feeds: replace, update, one feed per id, supplementary', () => {
  const fresh = () => seed(NOW);
  const feedOf = (d: CommerceDb, id: string) => d.feeds.find((f) => f.id === id)!;
  const run = (d: CommerceDb, id: string, mode: 'replace' | 'update', content: string) => ingestFeed(d, feedOf(d, id), { mode, trigger: 'manual', content, fileName: 'x', by: 't', at: new Date(NOW).toISOString() });
  it('the seeded feed content is a no-op update of what it already owns, except the ignored column', () => {
    const d = fresh(); const { upload } = run(d, 'feed_parts', 'update', feedOf(d, 'feed_parts').content);
    expect(upload).toMatchObject({ created: 0, updated: 0, deleted: 0, skipped: 0 });
    expect(upload.errors.find((e) => e.code === 'UNKNOWN_COLUMN')?.samples).toEqual(['promo_badge']);
  });
  it('update changes only the rows in the file; replace also deletes what is missing', () => {
    const d = fresh(); const file = 'id,quantity_to_sell_on_facebook\nBRK-SHOE-AV-R,7';
    const u = run(d, 'feed_parts', 'update', file).upload;
    expect(u).toMatchObject({ updated: 1, deleted: 0 });
    const p = d.products.find((x) => x.sku === 'BRK-SHOE-AV-R')!; expect(p.inventory).toBe(7); expect(p.title).toBe('Rear brake shoe set Avanza / Xenia'); expect(p.publish).toBe('out_of_sync');
    const owned = d.products.filter((x) => x.feedId === 'feed_parts' && !x.archived).length;
    const r = run(d, 'feed_parts', 'replace', file);
    expect(r.upload.deleted).toBe(owned - 1);
    expect(d.products.find((x) => x.sku === 'OIL-SYN-5W30-4L')).toMatchObject({ archived: true, publish: 'delete_pending' });
    expect(r.removed.length).toBeGreaterThan(0);
  });
  it('an id owned by another feed is skipped and reported; duplicates and missing ids too', () => {
    const d = fresh();
    d.feeds.push({ ...feedOf(d, 'feed_parts'), id: 'feed_b', name: 'B' });
    const { upload } = run(d, 'feed_b', 'update', 'id,title\nBRK-SHOE-AV-R,Other title\nNEW-1,New\nNEW-1,Again\n,No id');
    expect(upload).toMatchObject({ created: 1, skipped: 3 });
    expect(upload.errors.map((e) => e.code).sort()).toEqual(['DUPLICATE_ID_IN_FILE', 'ID_IN_OTHER_FEED', 'MISSING_ID', 'QUALITY_BLOCKED']);
    expect(d.products.find((x) => x.sku === 'BRK-SHOE-AV-R')!.title).toBe('Rear brake shoe set Avanza / Xenia');
  });
  it('a supplementary feed only updates existing items and never takes them over', () => {
    const d = fresh(); const { upload } = run(d, 'feed_stock', 'replace', feedOf(d, 'feed_stock').content);
    expect(upload.mode).toBe('update'); expect(upload.created).toBe(0); expect(upload.deleted).toBe(0);
    expect(upload.errors.find((e) => e.code === 'SUPPLEMENTARY_UNKNOWN_ID')?.samples).toEqual(['BRK-PAD-XX-F']);
    expect(d.products.find((x) => x.sku === 'BRK-SHOE-AV-R')).toMatchObject({ inventory: 18, feedId: 'feed_parts' });
  });
  it('a file without an id column is fatal and changes nothing', () => {
    const d = fresh(); const before = JSON.stringify(d.products);
    expect(run(d, 'feed_parts', 'replace', 'title,price\nX,1').upload.errors[0]).toMatchObject({ code: 'MISSING_ID', severity: 'fatal' });
    expect(JSON.stringify(d.products)).toBe(before);
  });
  it('schedules: hourly at :15, daily at 02:00, weekly on Monday', () => {
    const t = new Date(2026, 10, 27, 10, 20).getTime(); // Friday 10:20 local
    expect(new Date(nextRun({ interval: 'hourly', hour: 0, day: 1, minute: 15 }, t)).getHours()).toBe(11);
    const daily = new Date(nextRun({ interval: 'daily', hour: 2, day: 1, minute: 0 }, t)); expect([daily.getDate(), daily.getHours()]).toEqual([28, 2]);
    const weekly = new Date(nextRun({ interval: 'weekly', hour: 2, day: 1, minute: 0 }, t)); expect([weekly.getDay(), weekly.getDate()]).toEqual([1, 30]);
    expect(scheduleLabel({ interval: 'weekly', hour: 2, day: 1, minute: 0 })).toBe('Weekly on Monday at 02:00');
  });
});

describe('diagnostics (Product Item errors, catalog diagnostics)', () => {
  it('Meta item errors follow the content', () => {
    expect(metaItemErrors({ imageUrl: 'https://c/x-thumb.jpg', link: 'https://s/old/x', title: 'BRAKE FLUID DOT 4', inventory: null }).map((e) => e.type))
      .toEqual(['IMAGE_RESOLUTION_LOW', 'LANDING_PAGE_REDIRECTS', 'TITLE_ALL_CAPS', 'MISSING_INVENTORY']);
    expect(metaItemErrors(good)).toEqual([]);
  });
  it('the catalog view counts item, publish, feed and batch problems, high priority first', () => {
    const parts = db.products.filter((p) => p.catalogId === 'cat_parts');
    const d = catalogDiagnostics(parts, db.feeds, db.uploads, db.batches.filter((b) => b.catalogId === 'cat_parts'), NOW);
    expect(d[0].priority).toBe('high');
    expect(d.map((x) => x.type)).toEqual(expect.arrayContaining(['IMAGE_FETCH_FAILED', 'IMAGE_RESOLUTION_LOW', 'MISSING_INVENTORY', 'SUPPLEMENTARY_UNKNOWN_ID', 'ITEM_NOT_FOUND']));
    expect(d.find((x) => x.type === 'UNKNOWN_COLUMN')?.count).toBe(1); // only the latest upload of each feed counts
  });
});

describe('only data from Meta (no sample data)', () => {
  it('the console starts empty, with no pretend business, accounts or token', () => {
    const e = emptyDb();
    expect([e.catalogs.length, e.products.length, e.messages.length, e.sessions.length, e.partners.length, e.audit.length]).toEqual([0, 0, 0, 0, 0, 0]);
    expect([e.connection.business, e.connection.assets.whatsapp, e.connection.tokenExpiresAt]).toEqual([null, null, null]);
  });
  it('old saved data keeps only catalogs with a real Meta ID, and their own products and logs', () => {
    const old = seed(NOW);
    const real = { ...old.catalogs[0], id: 'cat_real', name: 'new_product_catalog', metaCatalogId: '4461476770605958' };
    const test = { ...old.catalogs[0], id: 'cat_test', name: 'Ratih STORE', metaCatalogId: null };
    const kept = keepMetaOnly({ ...old, catalogs: [...old.catalogs, real, test],
      products: [...old.products, { ...old.products[0], id: 'p_real', catalogId: 'cat_real' }, { ...old.products[0], id: 'p_test', catalogId: 'cat_test' }],
      syncRuns: [...old.syncRuns, { ...old.syncRuns[0], id: 'sr_real', catalogId: 'cat_real' }] });
    expect(kept.catalogs.map((c) => c.name)).toEqual(['new_product_catalog']); // samples (11-digit made-up IDs) and catalogs never on Meta go
    expect(kept.products.map((p) => p.id)).toEqual(['p_real']);
    expect(kept.syncRuns.map((r) => r.id)).toEqual(['sr_real']);
    expect([kept.messages.length, kept.sessions.length, kept.audit.length, kept.connection.business]).toEqual([0, 0, 0, null]);
  });
});
