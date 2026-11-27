// Catalog quality (FR-QUAL-01 to -03). Blocking issues are limited to what Meta requires for a catalog item (rule 7.2); everything
// else is a warning. Meta's catalog field reference marks no feed field as required; Shops (WhatsApp, Facebook, Instagram) need
// title, link, image_link, price, availability and condition, plus the id that matches the item. Description and brand are
// "Recommended" (Advantage+ catalog ads need a description and one of brand, GTIN or MPN), GTIN and MPN "Additional": they warn. Interpretation for the concept: a product with warnings only is still publishable (open point C-1 in the
// concept doc), so "ready to publish" = Valid or Warning.
import { AVAILABILITY, CONDITIONS, GENDERS, type Product, type Quality } from './types';

export type IssueCode =
  | 'sku_missing' | 'sku_duplicate' | 'title_missing' | 'title_too_long' | 'description_missing' | 'price_invalid' | 'currency_mismatch'
  | 'availability_invalid' | 'condition_invalid' | 'link_invalid' | 'image_missing' | 'image_invalid' | 'brand_missing'
  | 'description_short' | 'identifier_missing' | 'image_not_https' | 'part_number_missing' | 'out_of_stock' | 'idr_decimals'
  | 'gender_invalid' | 'inventory_invalid' | 'inventory_zero_in_stock' | 'variant_attrs_missing' | 'variant_duplicate';

export interface Issue { code: IssueCode; field: keyof Product | 'attributes'; blocking: boolean; text: string }

export const ISSUE_TEXT: Record<IssueCode, string> = {
  sku_missing: 'SKU is missing', sku_duplicate: 'SKU is used by another product in this catalog', title_missing: 'Title is missing',
  title_too_long: 'Title is longer than 200 characters', description_missing: 'No description: Meta recommends one (Advantage+ catalog ads need it)', price_invalid: 'Price is not a valid amount',
  currency_mismatch: "Currency does not match the catalog's currency", availability_invalid: 'Availability is not a value Meta accepts',
  condition_invalid: 'Condition is not new, refurbished or used', link_invalid: 'Product link is not a valid web address',
  image_missing: 'Image URL is missing', image_invalid: 'Image URL is not a valid web address', brand_missing: 'No brand, GTIN or MPN: Advantage+ catalog ads need one of them',
  description_short: 'Description is shorter than 30 characters', identifier_missing: 'No GTIN or MPN: Meta matches products better with one',
  image_not_https: 'Image URL is not HTTPS', part_number_missing: 'No part number attribute', out_of_stock: 'Out of stock: customers cannot order it',
  idr_decimals: 'IDR prices normally have no decimals',
  gender_invalid: 'Gender is not female, male or unisex', inventory_invalid: 'Inventory is not a whole number of 0 or more',
  inventory_zero_in_stock: 'Marked in stock, but the inventory is 0', variant_attrs_missing: 'Variant without size, color or gender: customers cannot tell it apart',
  variant_duplicate: 'Another variant in this item group has the same size, color and gender',
};

/** Variants of one item group among the catalog's active products: how many, and how often each size/color/gender combination occurs. */
export interface Groups { get(id: string): { n: number; keys: Map<string, number> } | undefined }
type VariantFields = Pick<Product, 'itemGroupId' | 'size' | 'color' | 'gender' | 'archived'>;
export const variantKey = (p: Pick<Product, 'size' | 'color' | 'gender'>) => [p.size, p.color, p.gender].map((x) => x.trim().toLowerCase()).join('|');
export function groupsOf(products: VariantFields[]): Groups {
  const m = new Map<string, { n: number; keys: Map<string, number> }>();
  for (const p of products) { const g = p.itemGroupId.trim(); if (p.archived || !g) continue;
    const e = m.get(g) || { n: 0, keys: new Map() }; e.n++; const k = variantKey(p); e.keys.set(k, (e.keys.get(k) || 0) + 1); m.set(g, e); }
  return m;
}

const isUrl = (s: string) => { try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; } };
export const priceOk = (s: string) => /^\d+(\.\d{1,2})?$/.test(s.trim()) && Number(s) > 0;

/** Every issue of one product. `skuCounts` holds how often each SKU appears among the catalog's active products. */
export type Checkable = Pick<Product, 'sku' | 'title' | 'description' | 'price' | 'currency' | 'availability' | 'condition' | 'link' | 'imageUrl' | 'brand' | 'gtin' | 'mpn' | 'attributes'
  | 'itemGroupId' | 'size' | 'color' | 'gender' | 'inventory'>;
export function checkProduct(p: Checkable, catalogCurrency: string, skuCounts?: Map<string, number>, groups?: Groups): Issue[] {
  const out: Issue[] = [];
  const add = (code: IssueCode, field: Issue['field'], blocking: boolean) => out.push({ code, field, blocking, text: ISSUE_TEXT[code] });
  const sku = p.sku.trim();
  if (!sku) add('sku_missing', 'sku', true); else if ((skuCounts?.get(sku.toLowerCase()) || 0) > 1) add('sku_duplicate', 'sku', true);
  if (!p.title.trim()) add('title_missing', 'title', true); else if (p.title.length > 200) add('title_too_long', 'title', true);
  if (!p.description.trim()) add('description_missing', 'description', false); else if (p.description.trim().length < 30) add('description_short', 'description', false);
  if (!priceOk(p.price)) add('price_invalid', 'price', true); else if (p.currency === 'IDR' && p.price.includes('.')) add('idr_decimals', 'price', false);
  if (p.currency !== catalogCurrency) add('currency_mismatch', 'currency', true);
  if (!(AVAILABILITY as string[]).includes(p.availability)) add('availability_invalid', 'availability', true);
  else if (p.availability === 'out of stock') add('out_of_stock', 'availability', false);
  if (!(CONDITIONS as string[]).includes(p.condition)) add('condition_invalid', 'condition', true);
  if (!isUrl(p.link)) add('link_invalid', 'link', true);
  if (!p.imageUrl.trim()) add('image_missing', 'imageUrl', true); else if (!isUrl(p.imageUrl)) add('image_invalid', 'imageUrl', true);
  else if (!p.imageUrl.startsWith('https:')) add('image_not_https', 'imageUrl', false);
  if (!p.brand.trim() && !p.gtin.trim() && !p.mpn.trim()) add('brand_missing', 'brand', false);
  else if (!p.gtin.trim() && !p.mpn.trim()) add('identifier_missing', 'gtin', false);
  if (!p.attributes.some((a) => a.key.toLowerCase().replace(/[\s_]/g, '') === 'partnumber' && a.value.trim())) add('part_number_missing', 'attributes', false);
  if (p.gender && !(GENDERS as string[]).includes(p.gender)) add('gender_invalid', 'gender', true);
  if (p.inventory !== null && !(Number.isInteger(p.inventory) && p.inventory >= 0)) add('inventory_invalid', 'inventory', true);
  else if (p.inventory === 0 && p.availability === 'in stock') add('inventory_zero_in_stock', 'inventory', false);
  const g = p.itemGroupId.trim() ? groups?.get(p.itemGroupId.trim()) : undefined;
  if (g && g.n > 1) {
    if (!p.size.trim() && !p.color.trim() && !p.gender) add('variant_attrs_missing', 'itemGroupId', false);
    else if ((g.keys.get(variantKey(p)) || 0) > 1) add('variant_duplicate', 'itemGroupId', false);
  }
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
  const counts = skuCountsOf(products); const groups = groupsOf(products);
  return products.map((p) => { const issues = p.archived ? [] : checkProduct(p, currency, counts, groups); return { product: p, issues, quality: qualityOf(issues) }; });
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
