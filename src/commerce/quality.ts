// Catalog quality (FR-QUAL-01 to -03). Blocking issues are limited to what Meta requires for a catalog item (rule 7.2); everything
// else is a warning. Interpretation for the concept: a product with warnings only is still publishable (open point C-1 in the
// concept doc), so "ready to publish" = Valid or Warning.
import { AVAILABILITY, CONDITIONS, type Product, type Quality } from './types';

export type IssueCode =
  | 'sku_missing' | 'sku_duplicate' | 'title_missing' | 'title_too_long' | 'description_missing' | 'price_invalid' | 'currency_mismatch'
  | 'availability_invalid' | 'condition_invalid' | 'link_invalid' | 'image_missing' | 'image_invalid' | 'brand_missing'
  | 'description_short' | 'identifier_missing' | 'image_not_https' | 'part_number_missing' | 'out_of_stock' | 'idr_decimals';

export interface Issue { code: IssueCode; field: keyof Product | 'attributes'; blocking: boolean; text: string }

export const ISSUE_TEXT: Record<IssueCode, string> = {
  sku_missing: 'SKU is missing', sku_duplicate: 'SKU is used by another product in this catalog', title_missing: 'Title is missing',
  title_too_long: 'Title is longer than 200 characters', description_missing: 'Description is missing', price_invalid: 'Price is not a valid amount',
  currency_mismatch: "Currency does not match the catalog's currency", availability_invalid: 'Availability is not a value Meta accepts',
  condition_invalid: 'Condition is not new, refurbished or used', link_invalid: 'Product link is not a valid web address',
  image_missing: 'Image URL is missing', image_invalid: 'Image URL is not a valid web address', brand_missing: 'Brand, GTIN or MPN is missing',
  description_short: 'Description is shorter than 30 characters', identifier_missing: 'No GTIN or MPN: Meta matches products better with one',
  image_not_https: 'Image URL is not HTTPS', part_number_missing: 'No part number attribute', out_of_stock: 'Out of stock: customers cannot order it',
  idr_decimals: 'IDR prices normally have no decimals',
};

const isUrl = (s: string) => { try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; } };
export const priceOk = (s: string) => /^\d+(\.\d{1,2})?$/.test(s.trim()) && Number(s) > 0;

/** Every issue of one product. `skuCounts` holds how often each SKU appears among the catalog's active products. */
export function checkProduct(p: Pick<Product, 'sku' | 'title' | 'description' | 'price' | 'currency' | 'availability' | 'condition' | 'link' | 'imageUrl' | 'brand' | 'gtin' | 'mpn' | 'attributes'>,
  catalogCurrency: string, skuCounts?: Map<string, number>): Issue[] {
  const out: Issue[] = [];
  const add = (code: IssueCode, field: Issue['field'], blocking: boolean) => out.push({ code, field, blocking, text: ISSUE_TEXT[code] });
  const sku = p.sku.trim();
  if (!sku) add('sku_missing', 'sku', true); else if ((skuCounts?.get(sku.toLowerCase()) || 0) > 1) add('sku_duplicate', 'sku', true);
  if (!p.title.trim()) add('title_missing', 'title', true); else if (p.title.length > 200) add('title_too_long', 'title', true);
  if (!p.description.trim()) add('description_missing', 'description', true); else if (p.description.trim().length < 30) add('description_short', 'description', false);
  if (!priceOk(p.price)) add('price_invalid', 'price', true); else if (p.currency === 'IDR' && p.price.includes('.')) add('idr_decimals', 'price', false);
  if (p.currency !== catalogCurrency) add('currency_mismatch', 'currency', true);
  if (!(AVAILABILITY as string[]).includes(p.availability)) add('availability_invalid', 'availability', true);
  else if (p.availability === 'out of stock') add('out_of_stock', 'availability', false);
  if (!(CONDITIONS as string[]).includes(p.condition)) add('condition_invalid', 'condition', true);
  if (!isUrl(p.link)) add('link_invalid', 'link', true);
  if (!p.imageUrl.trim()) add('image_missing', 'imageUrl', true); else if (!isUrl(p.imageUrl)) add('image_invalid', 'imageUrl', true);
  else if (!p.imageUrl.startsWith('https:')) add('image_not_https', 'imageUrl', false);
  if (!p.brand.trim() && !p.gtin.trim() && !p.mpn.trim()) add('brand_missing', 'brand', true);
  else if (!p.gtin.trim() && !p.mpn.trim()) add('identifier_missing', 'gtin', false);
  if (!p.attributes.some((a) => a.key.toLowerCase().replace(/[\s_]/g, '') === 'partnumber' && a.value.trim())) add('part_number_missing', 'attributes', false);
  return out;
}

export const qualityOf = (issues: Issue[]): Quality => (issues.some((i) => i.blocking) ? 'invalid' : issues.length ? 'warning' : 'valid');

export const skuCountsOf = (products: Pick<Product, 'sku' | 'archived'>[]) => {
  const m = new Map<string, number>();
  for (const p of products) if (!p.archived && p.sku.trim()) m.set(p.sku.trim().toLowerCase(), (m.get(p.sku.trim().toLowerCase()) || 0) + 1);
  return m;
};

export interface Checked { product: Product; issues: Issue[]; quality: Quality }
/** Check a catalog's products together (duplicates need the whole catalog). Archived products are not checked. */
export function checkCatalog(products: Product[], currency: string): Checked[] {
  const counts = skuCountsOf(products);
  return products.map((p) => { const issues = p.archived ? [] : checkProduct(p, currency, counts); return { product: p, issues, quality: qualityOf(issues) }; });
}

export interface Readiness { total: number; valid: number; warning: number; invalid: number; score: number; ready: number;
  byIssue: { code: IssueCode; blocking: boolean; count: number }[] }
/** Readiness score (FR-QUAL-03): Valid counts fully, Warning 80 %, Invalid nothing, over the catalog's active products. */
export function readiness(checked: Checked[]): Readiness {
  const active = checked.filter((c) => !c.product.archived);
  const n = (q: Quality) => active.filter((c) => c.quality === q).length;
  const valid = n('valid'), warning = n('warning'), invalid = n('invalid');
  const byIssue = new Map<IssueCode, { code: IssueCode; blocking: boolean; count: number }>();
  for (const c of active) for (const i of c.issues) { const e = byIssue.get(i.code) || { code: i.code, blocking: i.blocking, count: 0 }; e.count++; byIssue.set(i.code, e); }
  const total = active.length;
  return { total, valid, warning, invalid, ready: valid + warning, score: total ? Math.round(((valid + warning * 0.8) / total) * 100) : 0,
    byIssue: [...byIssue.values()].sort((a, b) => Number(b.blocking) - Number(a.blocking) || b.count - a.count) };
}
