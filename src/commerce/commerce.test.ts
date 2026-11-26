import { describe, expect, it } from 'vitest';
import { guessMapping, normPrice, parseCsv, rowToDraft, SAMPLE_CSV } from './csv';
import { checkCatalog, checkProduct, qualityOf, readiness } from './quality';
import { pickPartner, productBlock, sendChecks, windowOf } from './rules';
import { seed } from './seed';
import type { Product } from './types';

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
  });
  it('reads semicolon files saved by Excel in Indonesian', () => expect(parseCsv('id;title\nA;"x;y"')).toEqual([['id', 'title'], ['A', 'x;y']]));
});
