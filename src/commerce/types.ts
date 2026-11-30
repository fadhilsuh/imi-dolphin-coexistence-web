// 3Dolphins Commerce (BRD v0.2): the shapes the commerce screens work with. They mirror what the onboarding service would return under
// /api/console/networks/:networkId/commerce/*; in this concept a simulated service (store.ts) answers instead of Meta.

export type Channel = 'whatsapp' | 'messenger' | 'instagram';
/** How products enter a catalog (FR-CAT-02 to -05). One primary source per catalog (rule 7.2, Q-16). */
export type Source = 'manual' | 'file' | 'mbe' | 'catalog_api';
export type Availability = 'in stock' | 'out of stock' | 'preorder' | 'available for order' | 'discontinued';
export type Condition = 'new' | 'refurbished' | 'used';
export type Quality = 'valid' | 'warning' | 'invalid';
/** 3Dolphins' own publishing state; Meta's review is kept apart (rule 7.2: two sources of truth, stored separately). */
export type PublishState = 'not_published' | 'publishing' | 'published' | 'failed' | 'out_of_sync' | 'delete_pending' | 'deleted';
export type MetaReview = 'pending' | 'approved' | 'rejected' | null;

export interface Attribute { key: string; value: string }
export type Gender = 'female' | 'male' | 'unisex';

/** A non-fatal problem Meta reports on an ingested item (Product Item API `errors` field). Fatal ones stop ingestion and show as
 *  a publish failure instead. Read at publish and sync, so a fix shows up after the next sync. */
export interface MetaItemError { type: string; priority: 'high' | 'medium' | 'low'; impact: 'visibility' | 'checkout'; message: string }

export interface Product {
  id: string; catalogId: string; sku: string; title: string; description: string;
  price: string; currency: string; availability: Availability | string; condition: Condition | string;
  link: string; imageUrl: string; brand: string; gtin: string; mpn: string; category: string;
  attributes: Attribute[]; archived: boolean; source: Source;
  /** Meta variant fields: rows with the same item_group_id are one product in different sizes / colours (Catalog overview). */
  itemGroupId: string; size: string; color: string; gender: Gender | '';
  /** quantity_to_sell_on_facebook: the inventory count; null = not tracked. Updated in near real time with items_batch. */
  inventory: number | null;
  /** The product feed that owns this item. A product id can only exist in one feed at a time (Meta rule). */
  feedId: string | null;
  metaErrors: MetaItemError[];
  publish: PublishState; review: MetaReview; reviewReason: string | null;
  error: { code: string; message: string; transient: boolean } | null;
  firstPublishedAt: string | null; updatedAt: string;
}

export interface Catalog {
  id: string; name: string; currency: string; status: 'active' | 'archived'; source: Source;
  metaCatalogId: string | null; metaCatalogName: string | null; createdAt: string; lastSyncAt: string | null;
}

export interface ChannelAsset { id: string; name: string; handle: string; catalogId: string | null }
/** The network's Instagram professional account, connected in Settings (concept: Instagram API with Instagram Login). */
export interface InstagramLink { accountType: 'business' | 'creator'; followers: number; dms: boolean; products: boolean; connectedAt: string; connectedBy: string }
export interface Connection {
  status: 'not_connected' | 'connected' | 'token_expired';
  business: { id: string; name: string } | null;
  tokenExpiresAt: string | null; connectedAt: string | null; connectedBy: string | null;
  webhook: 'ok' | 'failing'; mbeEligible: boolean;
  assets: { whatsapp: ChannelAsset | null; messenger: ChannelAsset | null; instagram: ChannelAsset | null };
  /** Set while assets.instagram is: how the account was connected and what it is used for. Missing in older saved data: see igLink(). */
  instagram?: InstagramLink | null;
}

export interface Conversation { id: string; channel: Channel; contact: string; handle: string; lastInboundAt: string; lastText: string;
  /** Concept only: how long before page load the customer last wrote, so demo windows look the same on any day. */
  ageMs?: number;
  /** Simulated delivery outcome of the next send to this contact (for the concept only). */
  outcome?: 'ok' | 'transient_once' | 'undeliverable' }

export type MessageKind = 'single' | 'multi' | 'catalog' | 'template';
export type DeliveryStatus = 'submitted' | 'sent' | 'delivered' | 'read' | 'failed';
export interface StatusEvent { at: string; status: DeliveryStatus | 'retry'; source: 'meta' | '3dolphins'; note?: string }
export interface ProductMessage {
  id: string; conversationId: string; channel: Channel; kind: MessageKind; productIds: string[]; catalogId: string;
  header: string; body: string; status: DeliveryStatus; error: { code: string; message: string; transient: boolean } | null;
  createdAt: string; sentBy: string; attempts: number; events: StatusEvent[];
  /** Simulated Meta webhooks still to arrive (concept only): applied when their time has come. */
  plan?: { at: string; status: DeliveryStatus; error?: { code: string; message: string; transient: boolean } }[];
}

export interface Partner { id: string; name: string; mode: 'link' | 'api'; available: boolean; channels: Channel[]; note: string }
export interface PartnerRule { id: string; when: { kind: 'channel'; value: Channel } | { kind: 'category'; value: string } | { kind: 'default' }; partnerId: string }
export type CheckoutStatus = 'created' | 'sent' | 'completed' | 'abandoned' | 'failed';
export interface CheckoutEvent { id: string; at: string; type: CheckoutStatus | 'duplicate_ignored' | 'fallback'; source: 'partner' | '3dolphins'; note?: string }
export interface CheckoutSession {
  id: string; conversationId: string; messageId: string | null; partnerId: string; channel: Channel;
  items: { productId: string; title: string; qty: number; price: number }[]; total: number; currency: string;
  status: CheckoutStatus; link: string; createdAt: string; updatedAt: string; events: CheckoutEvent[]; seenEventIds: string[];
}

// ---- Product feeds (Meta Catalog overview: data sources, replace / update schedules, upload sessions) -----------------------------
export type FeedFormat = 'csv' | 'tsv' | 'rss_xml' | 'atom_xml' | 'google_sheets';
export type FeedMode = 'replace' | 'update';
export interface FeedSchedule { interval: 'hourly' | 'daily' | 'weekly'; /** 0–23 (daily / weekly) */ hour: number; /** 0 = Sunday (weekly) */ day: number; minute: number }
export interface ProductFeed {
  id: string; catalogId: string; name: string;
  /** Primary feeds add, update and delete items; supplementary feeds only change fields of items another feed owns. */
  kind: 'primary' | 'supplementary'; format: FeedFormat; url: string;
  /** Replace refreshes the whole feed (missing items are deleted); update changes only the items in the file. */
  replace: FeedSchedule | null; update: FeedSchedule | null;
  /** After each upload, publish what changed and passes the quality check (3Dolphins stays the quality gate). */
  autoPublish: boolean;
  /** Concept only: what the URL returns when 3Dolphins fetches it. */
  content: string;
  createdAt: string; nextReplaceAt: string | null; nextUpdateAt: string | null;
}
export interface FeedUploadError { code: string; severity: 'fatal' | 'error' | 'warning'; message: string; count: number; samples: string[] }
/** One upload session of a feed (Feed API `uploads`): its counts and its errors and warnings. */
export interface FeedUpload {
  id: string; feedId: string; catalogId: string; at: string; mode: FeedMode; trigger: 'schedule' | 'manual' | 'file';
  fileName: string; rows: number; created: number; updated: number; deleted: number; skipped: number; published: number;
  errors: FeedUploadError[]; by: string;
}
/** One items_batch session (near-real-time updates of volatile fields such as inventory and availability). */
export interface BatchSession {
  id: string; catalogId: string; at: string; handle: string; fields: string[]; requests: number; ok: number;
  errors: { retailerId: string; message: string }[]; by: string;
  /** SKUs whose result Meta had not given yet (the next sync reads it by handle). */
  pending?: string[];
}

export interface SyncRun { id: string; catalogId: string; at: string; kind: 'publish' | 'sync' | 'retry' | 'import' | 'pull' | 'feed' | 'batch'; ok: number; failed: number; retried: number; detail: string; by: string }
export interface AuditEntry { id: string; at: string; actor: string; action: string; detail: string }
export interface ApiErrorEntry { id: string; at: string; area: 'catalog' | 'messaging' | 'checkout' | 'auth'; code: string; message: string; transient: boolean }

export interface CommerceDb {
  version: number;
  catalogs: Catalog[]; products: Product[]; connection: Connection; conversations: Conversation[];
  messages: ProductMessage[]; partners: Partner[]; rules: PartnerRule[]; sessions: CheckoutSession[];
  syncRuns: SyncRun[]; audit: AuditEntry[]; apiErrors: ApiErrorEntry[];
  feeds: ProductFeed[]; uploads: FeedUpload[]; batches: BatchSession[];
}

export const CHANNEL_LABEL: Record<Channel, string> = { whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram' };
export const SOURCE_LABEL: Record<Source, string> = { manual: 'Added manually', file: 'CSV / XLSX upload', mbe: 'Meta Business Extension', catalog_api: 'Catalog API' };
export const PUBLISH_LABEL: Record<PublishState, string> = { not_published: 'Not published', publishing: 'Publishing', published: 'Published', failed: 'Failed', out_of_sync: 'Changes not synced', delete_pending: 'Delete at next sync', deleted: 'Deleted from Meta' };
export const QUALITY_LABEL: Record<Quality, string> = { valid: 'Valid', warning: 'Warning', invalid: 'Invalid' };
export const DELIVERY_LABEL: Record<DeliveryStatus, string> = { submitted: 'Submitted', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed' };
export const CHECKOUT_LABEL: Record<CheckoutStatus, string> = { created: 'Created', sent: 'Link sent', completed: 'Completed', abandoned: 'Abandoned', failed: 'Failed' };
export const KIND_LABEL: Record<MessageKind, string> = { single: 'Single product', multi: 'Multi-product', catalog: 'Catalog message', template: 'Product template' };
export const AVAILABILITY: Availability[] = ['in stock', 'out of stock', 'preorder', 'available for order', 'discontinued'];
export const CONDITIONS: Condition[] = ['new', 'refurbished', 'used'];
export const GENDERS: Gender[] = ['female', 'male', 'unisex'];
export const FORMAT_LABEL: Record<FeedFormat, string> = { csv: 'CSV', tsv: 'TSV', rss_xml: 'RSS XML', atom_xml: 'ATOM XML', google_sheets: 'Google Sheets' };
