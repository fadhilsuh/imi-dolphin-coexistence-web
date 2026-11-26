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

export interface Product {
  id: string; catalogId: string; sku: string; title: string; description: string;
  price: string; currency: string; availability: Availability | string; condition: Condition | string;
  link: string; imageUrl: string; brand: string; gtin: string; mpn: string; category: string;
  attributes: Attribute[]; archived: boolean; source: Source;
  publish: PublishState; review: MetaReview; reviewReason: string | null;
  error: { code: string; message: string; transient: boolean } | null;
  firstPublishedAt: string | null; updatedAt: string;
}

export interface Catalog {
  id: string; name: string; currency: string; status: 'active' | 'archived'; source: Source;
  metaCatalogId: string | null; metaCatalogName: string | null; createdAt: string; lastSyncAt: string | null;
}

export interface ChannelAsset { id: string; name: string; handle: string; catalogId: string | null }
export interface Connection {
  status: 'not_connected' | 'connected' | 'token_expired';
  business: { id: string; name: string } | null;
  tokenExpiresAt: string | null; connectedAt: string | null; connectedBy: string | null;
  webhook: 'ok' | 'failing'; mbeEligible: boolean;
  assets: { whatsapp: ChannelAsset | null; messenger: ChannelAsset | null; instagram: ChannelAsset | null };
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

export interface SyncRun { id: string; catalogId: string; at: string; kind: 'publish' | 'sync' | 'retry' | 'import' | 'pull'; ok: number; failed: number; retried: number; detail: string; by: string }
export interface AuditEntry { id: string; at: string; actor: string; action: string; detail: string }
export interface ApiErrorEntry { id: string; at: string; area: 'catalog' | 'messaging' | 'checkout' | 'auth'; code: string; message: string; transient: boolean }

export interface CommerceDb {
  version: number;
  catalogs: Catalog[]; products: Product[]; connection: Connection; conversations: Conversation[];
  messages: ProductMessage[]; partners: Partner[]; rules: PartnerRule[]; sessions: CheckoutSession[];
  syncRuns: SyncRun[]; audit: AuditEntry[]; apiErrors: ApiErrorEntry[];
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
