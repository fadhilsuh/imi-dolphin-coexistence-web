// Demo data for the commerce concept: an automotive parts tenant (BRD §10: parts are standard products with custom attributes such as
// part number and fitment). Times are relative to "now" so the messaging windows always show a mix of open and closed.
import type { Catalog, CheckoutSession, CommerceDb, Conversation, Product, ProductMessage, StatusEvent } from './types';

const H = 3600_000, D = 24 * H;

export function seed(now = Date.now()): CommerceDb {
  const at = (ms: number) => new Date(now - ms).toISOString();
  const catalogs: Catalog[] = [
    { id: 'cat_parts', name: 'Prima Parts', currency: 'IDR', status: 'active', source: 'file', metaCatalogId: '61574410293', metaCatalogName: 'Prima Parts (3Dolphins)', createdAt: at(21 * D), lastSyncAt: at(5 * H) },
    { id: 'cat_acc', name: 'Prima Accessories', currency: 'IDR', status: 'active', source: 'catalog_api', metaCatalogId: '61570098812', metaCatalogName: 'Prima Accessories Shop', createdAt: at(9 * D), lastSyncAt: at(26 * H) },
  ];
  type P = Partial<Product> & Pick<Product, 'sku' | 'title' | 'price' | 'category'>;
  const base = (catalogId: string, source: Product['source'], i: number, p: P): Product => ({
    id: `${catalogId}_p${i}`, catalogId, description: `${p.title}. Genuine-spec part with 6 months warranty, checked before shipping from our Jakarta warehouse.`,
    currency: 'IDR', availability: 'in stock', condition: 'new', link: `https://shop.prima.example/p/${p.sku.toLowerCase()}`, imageUrl: `https://cdn.prima.example/img/${p.sku.toLowerCase()}.jpg`,
    brand: 'Aisin', gtin: '', mpn: p.sku, attributes: [{ key: 'part_number', value: p.sku }, { key: 'fitment', value: 'Toyota Avanza 2019+' }], archived: false, source,
    publish: 'published', review: 'approved', reviewReason: null, error: null, firstPublishedAt: at(20 * D), updatedAt: at((i + 1) * 7 * H), ...p,
  });
  const parts: P[] = [
    { sku: 'BRK-SHOE-AV-R', title: 'Rear brake shoe set Avanza / Xenia', price: '245000', category: 'Brakes', brand: 'Aisin' },
    { sku: 'OIL-SYN-5W30-4L', title: 'Fully synthetic engine oil 5W-30, 4 L', price: '420000', category: 'Oils & fluids', brand: 'Shell', attributes: [{ key: 'part_number', value: '550046244' }, { key: 'fitment', value: 'Petrol engines, API SP' }] },
    { sku: 'AIR-FLT-XP-01', title: 'Air filter Mitsubishi Xpander', price: '95000', category: 'Filters', brand: 'Sakura', attributes: [{ key: 'part_number', value: 'A-28470' }, { key: 'fitment', value: 'Mitsubishi Xpander 2017+' }] },
    { sku: 'RAD-CLT-1L', title: 'Radiator coolant ready-to-use, 1 L', price: '48000', category: 'Oils & fluids', brand: 'Prestone' },
    { sku: 'TIM-BELT-GN', title: 'Timing belt kit Grand New Innova diesel', price: '1350000', category: 'Engine', brand: 'Gates', attributes: [{ key: 'part_number', value: 'K015603XS' }, { key: 'fitment', value: 'Toyota Innova 2GD 2016+' }] },
    { sku: 'SHK-ABS-BR-F', title: 'Front shock absorber Honda Brio (pair)', price: '1150000', category: 'Suspension', brand: 'KYB', attributes: [{ key: 'part_number', value: '339422' }, { key: 'fitment', value: 'Honda Brio 2018+' }] },
    { sku: 'HDL-LED-H4', title: 'LED headlight bulb H4, 6000K (pair)', price: '385000', category: 'Accessories', brand: 'Philips' },
    { sku: 'CLT-KIT-AG', title: 'Clutch kit Toyota Agya / Daihatsu Ayla', price: '1625000', category: 'Transmission', brand: 'Exedy', review: 'pending', firstPublishedAt: at(3 * H) },
    { sku: 'WPR-SET-RS', title: 'Wiper blade set Toyota Rush (2 pcs)', price: '210000', category: 'Accessories', brand: 'Bosch', review: 'rejected', reviewReason: 'Image has a text overlay (Meta commerce policy: image quality)' },
    { sku: 'BAT-NS60', title: 'Car battery NS60 45Ah maintenance-free', price: '1095000', category: 'Electrical', brand: 'GS Astra', publish: 'out_of_sync', updatedAt: at(2 * H) },
    { sku: 'ALT-RB-AV', title: 'Alternator (rebuilt) Avanza 1.3', price: '2450000', category: 'Electrical', brand: 'Denso', publish: 'failed', review: null, firstPublishedAt: null,
      imageUrl: 'https://cdn.prima.example/img/missing/alt-rb-av.jpg', error: { code: 'image_fetch_failed', message: 'Meta could not download the image (HTTP 404).', transient: false } },
    { sku: 'FUEL-PMP-IN', title: 'Fuel pump assembly Innova petrol', price: '1890000', category: 'Fuel system', brand: 'Denso', publish: 'not_published', review: null, firstPublishedAt: null, imageUrl: '' },
    { sku: 'CV-JNT-XN', title: 'CV joint outer Xenia', price: '1.2jt', category: 'Drivetrain', brand: 'GMB', publish: 'not_published', review: null, firstPublishedAt: null },
    { sku: 'SEAT-CVR-MPV', title: 'Seat cover MPV 3 rows', price: '899000', category: 'Accessories', brand: 'Prima', mpn: '', description: 'Seat cover, 3 rows.', attributes: [{ key: 'fitment', value: '7-seat MPV' }],
      publish: 'not_published', review: null, firstPublishedAt: null },
    { sku: 'SPK-PLG-IR-4', title: 'Iridium spark plug (set of 4)', price: '360000', category: 'Ignition', brand: 'NGK', publish: 'not_published', review: null, firstPublishedAt: null },
    { sku: 'TIRE-185-65R15', title: 'Tyre 185/65 R15', price: '780000', category: 'Tyres', brand: 'Bridgestone', archived: true, publish: 'delete_pending' },
  ];
  const acc: P[] = [
    { sku: 'ACC-DASHCAM-2K', title: 'Dash camera 2K with GPS', price: '1250000', category: 'Accessories', brand: 'Xiaomi', attributes: [{ key: 'part_number', value: 'MJ-2K-GPS' }] },
    { sku: 'ACC-PHONE-MNT', title: 'Magnetic phone mount for air vent', price: '149000', category: 'Accessories', brand: 'Baseus', attributes: [{ key: 'part_number', value: 'SUMQ-01' }] },
    { sku: 'ACC-FLOOR-AV', title: 'Rubber floor mat set Avanza', price: '325000', category: 'Accessories', brand: 'Prima', attributes: [{ key: 'part_number', value: 'FM-AV19' }, { key: 'fitment', value: 'Toyota Avanza 2019+' }] },
    { sku: 'ACC-PERFUME-01', title: 'Car perfume, ocean breeze', price: '59000', category: 'Accessories', brand: 'Carall', attributes: [{ key: 'part_number', value: 'CR-OB-01' }] },
    { sku: 'ACC-USB-C-PD', title: 'Dual USB-C car charger 45 W', price: '189000', category: 'Accessories', brand: 'Anker', attributes: [{ key: 'part_number', value: 'A2741' }] },
  ];
  const products = [...parts.map((p, i) => base('cat_parts', 'file', i, p)), ...acc.map((p, i) => base('cat_acc', 'catalog_api', i, p))];

  const conversations: Conversation[] = [
    { id: 'cv_budi', channel: 'whatsapp', contact: 'Budi Santoso', handle: '+62 812-3456-7781', lastInboundAt: at(12 * 60_000), ageMs: 12 * 60_000, lastText: 'Ada kampas rem belakang untuk Avanza 2020?', outcome: 'ok' },
    { id: 'cv_dewi', channel: 'messenger', contact: 'Dewi Lestari', handle: 'Messenger', lastInboundAt: at(40 * 60_000), ageMs: 40 * 60_000, lastText: 'Do you have LED headlight bulbs for H4?', outcome: 'ok' },
    { id: 'cv_joko', channel: 'whatsapp', contact: 'Joko Prasetyo', handle: '+62 896-0000-1312', lastInboundAt: at(1.2 * H), ageMs: 1.2 * H, lastText: 'Kirim katalog lengkap dong', outcome: 'undeliverable' },
    { id: 'cv_reza', channel: 'instagram', contact: 'Reza Maulana', handle: '@garasi.reza', lastInboundAt: at(2 * H), ageMs: 2 * H, lastText: 'Kak, dashcam yang 2K ready?', outcome: 'ok' },
    { id: 'cv_siti', channel: 'whatsapp', contact: 'Siti Rahayu', handle: '+62 813-9012-4410', lastInboundAt: at(3 * H), ageMs: 3 * H, lastText: 'Oli yang cocok untuk Xpander apa ya?', outcome: 'ok' },
    { id: 'cv_andi', channel: 'whatsapp', contact: 'Andi Wijaya', handle: '+62 857-2231-0099', lastInboundAt: at(22.6 * H), ageMs: 22.6 * H, lastText: 'Harga aki NS60 berapa?', outcome: 'transient_once' },
    { id: 'cv_rina', channel: 'whatsapp', contact: 'Rina Kusuma', handle: '+62 811-7788-1200', lastInboundAt: at(31 * H), ageMs: 31 * H, lastText: 'Terima kasih, nanti saya kabari', outcome: 'ok' },
    { id: 'cv_ferry', channel: 'instagram', contact: 'Ferry Gunawan', handle: '@ferry.otomotif', lastInboundAt: at(3 * D), ageMs: 3 * D, lastText: 'Masih ada stok floor mat?', outcome: 'ok' },
  ];

  const ev = (t: number, list: [StatusEvent['status'], number, StatusEvent['source']?, string?][]): StatusEvent[] =>
    list.map(([status, off, source = 'meta', note]) => ({ at: at(t - off), status, source: status === 'submitted' ? '3dolphins' : source, ...(note ? { note } : {}) }));
  const msg = (id: string, conv: string, ch: ProductMessage['channel'], kind: ProductMessage['kind'], pids: string[], t: number, status: ProductMessage['status'], by: string,
    extra: Partial<ProductMessage> = {}): ProductMessage => ({
    id, conversationId: conv, channel: ch, kind, productIds: pids, catalogId: pids[0]?.startsWith('cat_acc') ? 'cat_acc' : 'cat_parts', header: kind === 'multi' ? 'Pilihan untuk Anda' : '',
    body: kind === 'single' ? '' : 'Berikut produk yang cocok untuk mobil Anda.', status, error: null, createdAt: at(t), sentBy: by, attempts: 1,
    events: ev(t, status === 'failed' ? [['submitted', 0], ['failed', 2000]] : [['submitted', 0], ['sent', 1500], ['delivered', 4000], ...(status === 'read' ? [['read', 60_000] as [StatusEvent['status'], number]] : [])]), ...extra,
  });
  const messages: ProductMessage[] = [
    msg('pm_01', 'cv_siti', 'whatsapp', 'multi', ['cat_parts_p1', 'cat_parts_p2', 'cat_parts_p3'], 2.6 * H, 'read', 'Wulan'),
    msg('pm_02', 'cv_dewi', 'messenger', 'template', ['cat_parts_p6'], 30 * 60_000, 'delivered', 'Wulan'),
    msg('pm_03', 'cv_reza', 'instagram', 'template', ['cat_acc_p0', 'cat_acc_p4'], 1.5 * H, 'read', 'Demo Admin'),
    msg('pm_04', 'cv_budi', 'whatsapp', 'single', ['cat_parts_p0'], 2 * D, 'read', 'Wulan'),
    msg('pm_05', 'cv_rina', 'whatsapp', 'catalog', ['cat_parts_p4'], 1.6 * D, 'delivered', 'Wulan'),
    msg('pm_06', 'cv_andi', 'whatsapp', 'single', ['cat_parts_p9'], 3 * D, 'failed', 'Demo Admin', { error: { code: '131026', message: 'Message undeliverable: the number could not receive it.', transient: false } }),
    msg('pm_07', 'cv_ferry', 'instagram', 'template', ['cat_acc_p2'], 3.2 * D, 'read', 'Wulan'),
    msg('pm_08', 'cv_siti', 'whatsapp', 'single', ['cat_parts_p5'], 4 * D, 'read', 'Wulan'),
    msg('pm_09', 'cv_budi', 'whatsapp', 'multi', ['cat_parts_p0', 'cat_parts_p3', 'cat_parts_p5', 'cat_parts_p6'], 5 * D, 'delivered', 'Demo Admin'),
    msg('pm_10', 'cv_joko', 'whatsapp', 'catalog', [], 5.5 * D, 'failed', 'Wulan', { error: { code: '130429', message: 'Rate limit hit: too many messages sent from this number.', transient: true } }),
    msg('pm_11', 'cv_dewi', 'messenger', 'template', ['cat_parts_p6', 'cat_parts_p1'], 6 * D, 'read', 'Wulan'),
  ];

  const sess = (id: string, conv: string, ch: CheckoutSession['channel'], partnerId: string, items: [string, string, number, number][], t: number, status: CheckoutSession['status'], messageId: string | null): CheckoutSession => {
    const total = items.reduce((n, [, , q, p]) => n + q * p, 0);
    const events: CheckoutSession['events'] = [{ id: `${id}_e1`, at: at(t), type: 'created', source: '3dolphins' }, { id: `${id}_e2`, at: at(t - 20_000), type: 'sent', source: '3dolphins', note: 'Checkout link sent in the conversation' }];
    if (status === 'completed' || status === 'abandoned' || status === 'failed') events.push({ id: `evt_${id}_3`, at: at(t - (status === 'abandoned' ? 24 * H : 25 * 60_000)), type: status, source: 'partner' });
    return { id, conversationId: conv, messageId, partnerId, channel: ch, items: items.map(([productId, title, qty, price]) => ({ productId, title, qty, price })), total, currency: 'IDR', status,
      link: `https://checkout.paynow.example/s/${id}`, createdAt: at(t), updatedAt: events[events.length - 1].at, events, seenEventIds: events.filter((e) => e.source === 'partner').map((e) => e.id) };
  };
  const sessions: CheckoutSession[] = [
    sess('chk_1001', 'cv_siti', 'whatsapp', 'pt_klik', [['cat_parts_p1', 'Fully synthetic engine oil 5W-30, 4 L', 1, 420000], ['cat_parts_p2', 'Air filter Mitsubishi Xpander', 1, 95000]], 2.4 * H, 'completed', 'pm_01'),
    sess('chk_1002', 'cv_reza', 'instagram', 'pt_paynow', [['cat_acc_p0', 'Dash camera 2K with GPS', 1, 1250000]], 1.3 * H, 'sent', 'pm_03'),
    sess('chk_1003', 'cv_budi', 'whatsapp', 'pt_klik', [['cat_parts_p0', 'Rear brake shoe set Avanza / Xenia', 2, 245000]], 1.9 * D, 'completed', 'pm_04'),
    sess('chk_1004', 'cv_rina', 'whatsapp', 'pt_klik', [['cat_parts_p4', 'Timing belt kit Grand New Innova diesel', 1, 1350000]], 1.5 * D, 'abandoned', 'pm_05'),
    sess('chk_1005', 'cv_ferry', 'instagram', 'pt_paynow', [['cat_acc_p2', 'Rubber floor mat set Avanza', 1, 325000]], 3.1 * D, 'completed', 'pm_07'),
    sess('chk_1006', 'cv_dewi', 'messenger', 'pt_paynow', [['cat_parts_p6', 'LED headlight bulb H4, 6000K (pair)', 1, 385000]], 6 * D, 'failed', 'pm_11'),
    sess('chk_1007', 'cv_siti', 'whatsapp', 'pt_klik', [['cat_parts_p5', 'Front shock absorber Honda Brio (pair)', 1, 1150000]], 3.9 * D, 'completed', 'pm_08'),
  ];

  return {
    version: 1, catalogs, products, conversations, messages, sessions,
    connection: { status: 'connected', business: { id: '1029384756', name: 'PT Prima Otomotif' }, tokenExpiresAt: new Date(now + 9 * D).toISOString(), connectedAt: at(21 * D),
      connectedBy: 'Demo Admin', webhook: 'ok', mbeEligible: false,
      assets: { whatsapp: { id: '1182736450', name: 'Prima Otomotif', handle: '+62 21 5000 1234', catalogId: 'cat_parts' },
        messenger: { id: '1093847561', name: 'Prima Otomotif (Page)', handle: 'facebook.com/primaotomotif', catalogId: 'cat_parts' },
        instagram: { id: '1784012938', name: 'prima.otomotif', handle: '@prima.otomotif', catalogId: 'cat_acc' } } },
    partners: [
      { id: 'pt_paynow', name: 'PayNow Checkout', mode: 'link', available: true, channels: ['whatsapp', 'messenger', 'instagram'], note: 'Hosted checkout page; card, VA and e-wallets' },
      { id: 'pt_klik', name: 'KlikBayar', mode: 'link', available: true, channels: ['whatsapp'], note: 'QRIS and virtual account; WhatsApp only' },
      { id: 'pt_market', name: 'Marketplace Store', mode: 'api', available: false, channels: ['whatsapp', 'messenger', 'instagram'], note: 'Session handed over by API; under maintenance' },
    ],
    rules: [
      { id: 'r1', when: { kind: 'category', value: 'Accessories' }, partnerId: 'pt_market' },
      { id: 'r2', when: { kind: 'channel', value: 'whatsapp' }, partnerId: 'pt_klik' },
      { id: 'r3', when: { kind: 'default' }, partnerId: 'pt_paynow' },
    ],
    syncRuns: [
      { id: 'sr_4', catalogId: 'cat_parts', at: at(5 * H), kind: 'publish', ok: 1, failed: 1, retried: 0, detail: '1 published · 1 failed (image could not be downloaded)', by: 'Demo Admin' },
      { id: 'sr_3', catalogId: 'cat_acc', at: at(26 * H), kind: 'pull', ok: 5, failed: 0, retried: 0, detail: '5 products pulled from Meta catalog “Prima Accessories Shop”', by: 'Demo Admin' },
      { id: 'sr_2', catalogId: 'cat_parts', at: at(4 * D), kind: 'sync', ok: 3, failed: 0, retried: 1, detail: '3 updates synced · 1 retried after a rate limit', by: 'Wulan' },
      { id: 'sr_1', catalogId: 'cat_parts', at: at(20 * D), kind: 'publish', ok: 10, failed: 0, retried: 0, detail: '10 published', by: 'Demo Admin' },
    ],
    apiErrors: [
      { id: 'ae_1', at: at(5 * H), area: 'catalog', code: 'image_fetch_failed', message: 'ALT-RB-AV: Meta could not download the image (HTTP 404).', transient: false },
      { id: 'ae_2', at: at(3 * D), area: 'messaging', code: '131026', message: 'Message to +62 857-2231-0099 undeliverable.', transient: false },
      { id: 'ae_3', at: at(4 * D), area: 'catalog', code: '4', message: 'Application request limit reached; retried after 30 s.', transient: true },
      { id: 'ae_4', at: at(5.5 * D), area: 'messaging', code: '130429', message: 'Rate limit hit on +62 21 5000 1234.', transient: true },
    ],
    audit: [
      { id: 'au_5', at: at(5 * H), actor: 'Demo Admin', action: 'Published products', detail: 'Prima Parts · 2 products' },
      { id: 'au_4', at: at(26 * H), actor: 'Demo Admin', action: 'Pulled products from Meta', detail: 'Prima Accessories · 5 products' },
      { id: 'au_3', at: at(9 * D), actor: 'Demo Admin', action: 'Linked catalog to channel', detail: 'Instagram @prima.otomotif → Prima Accessories' },
      { id: 'au_2', at: at(20 * D), actor: 'Demo Admin', action: 'Imported CSV', detail: 'Prima Parts · parts_nov.csv · 16 rows' },
      { id: 'au_1', at: at(21 * D), actor: 'Demo Admin', action: 'Connected Meta', detail: 'Business portfolio PT Prima Otomotif' },
    ],
  };
}
