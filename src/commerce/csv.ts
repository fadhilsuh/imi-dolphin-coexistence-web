// CSV import (FR-CAT-03): parse, guess the column mapping, turn rows into product drafts. The real service parses in the background
// with a streaming parser (NFR Performance); the concept parses in the browser.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  const first = s.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ','; // Excel in id-ID saves with ;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => { const v = String(c); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(',')).join('\n');

/** Product fields a column can feed. `attr:*` become custom attributes (part number, fitment). */
export const TARGETS = [
  { key: 'sku', label: 'SKU (id)', required: true }, { key: 'title', label: 'Title', required: true }, { key: 'description', label: 'Description', required: true },
  { key: 'price', label: 'Price', required: true }, { key: 'currency', label: 'Currency', required: false }, { key: 'availability', label: 'Availability', required: true },
  { key: 'condition', label: 'Condition', required: true }, { key: 'link', label: 'Product link', required: true }, { key: 'imageUrl', label: 'Image URL', required: true },
  { key: 'brand', label: 'Brand', required: true }, { key: 'gtin', label: 'GTIN', required: false }, { key: 'mpn', label: 'MPN', required: false },
  { key: 'category', label: 'Category', required: false }, { key: 'attr:part_number', label: 'Attribute: part number', required: false },
  { key: 'attr:fitment', label: 'Attribute: vehicle fitment', required: false },
] as const;
export type Target = (typeof TARGETS)[number]['key'] | '';

const ALIASES: Record<string, Target> = {
  id: 'sku', sku: 'sku', retailer_id: 'sku', kode: 'sku', title: 'title', name: 'title', nama: 'title', product_name: 'title', description: 'description', deskripsi: 'description',
  price: 'price', harga: 'price', currency: 'currency', availability: 'availability', stock: 'availability', stok: 'availability', condition: 'condition', kondisi: 'condition',
  link: 'link', url: 'link', product_url: 'link', image_link: 'imageUrl', image: 'imageUrl', image_url: 'imageUrl', gambar: 'imageUrl', brand: 'brand', merek: 'brand',
  gtin: 'gtin', ean: 'gtin', mpn: 'mpn', category: 'category', kategori: 'category', part_number: 'attr:part_number', partno: 'attr:part_number', part_no: 'attr:part_number',
  fitment: 'attr:fitment', vehicle_fitment: 'attr:fitment', compatible_with: 'attr:fitment',
};
export const guessMapping = (header: string[]): Target[] => {
  const used = new Set<Target>();
  return header.map((h) => { const t = ALIASES[h.trim().toLowerCase().replace(/[\s-]+/g, '_')] || ''; if (!t || used.has(t)) return ''; used.add(t); return t; });
};

export interface Draft { sku: string; title: string; description: string; price: string; currency: string; availability: string; condition: string; link: string;
  imageUrl: string; brand: string; gtin: string; mpn: string; category: string; attributes: { key: string; value: string }[] }

/** One row → a product draft. A "Rp 1.250.000" style price is normalised to 1250000. */
export function rowToDraft(row: string[], mapping: Target[], currency: string): Draft {
  const d: Draft = { sku: '', title: '', description: '', price: '', currency, availability: '', condition: 'new', link: '', imageUrl: '', brand: '', gtin: '', mpn: '', category: '', attributes: [] };
  mapping.forEach((t, i) => {
    const v = (row[i] ?? '').trim(); if (!t) return;
    if (t.startsWith('attr:')) { if (v) d.attributes.push({ key: t.slice(5), value: v }); return; }
    if (t === 'price') { d.price = normPrice(v); return; }
    if (t === 'currency') { d.currency = v.toUpperCase() || currency; return; }
    if (t === 'availability' || t === 'condition') { d[t] = v.toLowerCase().replace(/_/g, ' '); return; }
    (d as unknown as Record<string, string>)[t] = v;
  });
  return d;
}

export function normPrice(v: string): string {
  let s = v.replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.250.000 or 1.250.000,50
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, ''); // 1,250,000.50
  else s = s.replace(',', '.');
  return s;
}

export const SAMPLE_CSV = toCsv([
  ['id', 'title', 'description', 'price', 'availability', 'condition', 'link', 'image_link', 'brand', 'mpn', 'category', 'part_number', 'fitment'],
  ['BRK-PAD-AV-F', 'Front brake pad set Avanza 2019+', 'Ceramic front brake pads, low dust and quiet braking. Sold as a set of 4 for both front wheels.', 'Rp 385.000', 'in stock', 'new', 'https://shop.prima.example/p/brk-pad-av-f', 'https://cdn.prima.example/img/brk-pad-av-f.jpg', 'Aisin', 'BP-AV19F', 'Brakes', '04465-BZ170', 'Toyota Avanza 2019-2024'],
  ['OIL-FLT-HR-01', 'Oil filter Honda Brio / Mobilio', 'Genuine-spec oil filter for 1.2 L and 1.5 L i-VTEC engines. Change every 10,000 km.', '65000', 'in stock', 'new', 'https://shop.prima.example/p/oil-flt-hr-01', 'https://cdn.prima.example/img/oil-flt-hr-01.jpg', 'Honda', '15400-RAF-T01', 'Filters', '15400-RAF-T01', 'Honda Brio, Mobilio, BR-V'],
  ['WPR-BLD-22', 'Wiper blade 22 inch', 'Frameless wiper blade.', '120000', 'in stock', 'new', 'https://shop.prima.example/p/wpr-bld-22', 'http://cdn.prima.example/img/wpr-bld-22.jpg', 'Bosch', '', 'Accessories', '', 'Universal hook'],
  ['SPK-PLG-IR', 'Iridium spark plug', 'Iridium spark plug with fine-wire centre electrode for a stronger spark and longer life.', 'abc', 'in stock', 'new', 'https://shop.prima.example/p/spk-plg-ir', '', 'NGK', 'ILZKR7B11', 'Ignition', 'ILZKR7B11', 'Toyota, Honda, Daihatsu'],
  ['OIL-FLT-HR-01', 'Oil filter Honda (duplicate row)', 'Duplicate of an existing SKU to show the duplicate check in the error report.', '65000', 'in stock', 'new', 'https://shop.prima.example/p/oil-flt-hr-01', 'https://cdn.prima.example/img/oil-flt-hr-01.jpg', 'Honda', '', 'Filters', '', ''],
  ['BAT-NS40', 'Car battery NS40ZL 35Ah', 'Maintenance-free battery for small cars and MPVs, 35Ah, 18 months warranty.', '875000', 'out of stock', 'new', 'https://shop.prima.example/p/bat-ns40', 'https://cdn.prima.example/img/bat-ns40.jpg', 'GS Astra', 'NS40ZL', 'Electrical', 'NS40ZL', 'Avanza, Xenia, Brio, Agya'],
]);
