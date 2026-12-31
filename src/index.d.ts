export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions<TBody = unknown> {
  method?: HttpMethod;
  path: `/${string}`;
  query?: Record<string, QueryValue>;
  /** JSON value, or `FormData` / `Blob` for multipart upload bodies. */
  body?: TBody;
  headers?: HeadersInit;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface Transport {
  request<TResponse = unknown, TBody = unknown>(options: RequestOptions<TBody>): Promise<TResponse>;
}

export interface FetchTransportOptions {
  apiKey: string;
  /** API origin. Defaults to `https://api.comraid.io`. */
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  maxRetries?: number;
}

export type ComRaidOptions =
  | (FetchTransportOptions & { transport?: never })
  | { transport: Transport; apiKey?: never; baseUrl?: never; fetch?: never; timeoutMs?: never; maxRetries?: never };

export class ComRaidError extends Error {
  code?: string;
  status?: number;
  requestId?: string;
  retryable: boolean;
  details?: unknown;
}

export class ComRaidTimeoutError extends ComRaidError {
  timeoutMs: number;
}

export class FetchTransport implements Transport {
  constructor(options: FetchTransportOptions);
  request<TResponse = unknown, TBody = unknown>(options: RequestOptions<TBody>): Promise<TResponse>;
}

/** Derived from OpenAPI `PushAction`. */
export interface PushAction {
  id: string;
  text: string;
  icon?: string;
}

/**
 * Countdown Notification: Android shows a live countdown to `ends_at` and removes
 * the Notification at zero. iOS shows it as a Live Activity (iOS 17.2+, when the app has
 * the ComRaid widget) and as an ordinary notification otherwise.
 */
export interface PushCountdown {
  /** RFC3339. After send time (`send_at`, else now), at most 24h after it. */
  ends_at: string;
  /**
   * Where the timer is drawn. `top` (default) ticks in the notification header and the
   * Notification goes at zero. `right_side` puts the timer to the right of the title and body and
   * leaves it at 00:00 until the person dismisses it.
   */
  style?: "top" | "right_side";
}

/**
 * Pinned Notification: asks Android to keep the Notification from being dismissed.
 * Best effort (Android 14+ lets users swipe it away in most cases); iOS ignores it.
 * `{}` means 8h after send time. With `countdown`, `countdown.ends_at` replaces this limit.
 */
export interface PushPinned {
  /** RFC3339. After send time, at most 24h after it. Rejected with `send_at_local`. */
  until?: string;
}

/**
 * Push Content fields the push Channel supports (OpenAPI `content.push`).
 * Callers pass these flat; the SDK nests them under `content.push`.
 * Rich fields map 1:1; `deep_link` is delivered to devices as `cr_deep_link`.
 */
export interface PushContent {
  /**
   * When true, Data-only Notification: Provider omits system tray UI.
   * Title/body become optional app hints; Message `data` must be non-empty.
   */
  data_only?: boolean;
  title?: string;
  body?: string;
  image_url?: string | null;
  /** First-class deep link / launch URL → device payload `cr_deep_link`. */
  deep_link?: string | null;
  /** Custom notification sound resource name; APNs uses `default` when omitted. */
  sound?: string | null;
  /** iOS alert subtitle (ignored on Android system notifications). */
  subtitle?: string | null;
  /** iOS badge; Android hybrid notifications map to notification count when supported. */
  badge?: number | null;
  /** iOS thread-id / Android notification tag. */
  thread_id?: string | null;
  platforms?: Array<"android" | "ios">;
  actions?: PushAction[];
  /**
   * Countdown Notification (Android; iOS as a Live Activity when the app supports it).
   * Rejected with `send_at_local`.
   * Effective `ttl` is capped at the time from send to `ends_at`.
   */
  countdown?: PushCountdown;
  /** Pinned Notification (Android only, best effort). */
  pinned?: PushPinned;
  /**
   * Who shows the notification on Android. `sdk` (default): the ComRaid SDK draws it. `system`
   * (advanced): Google draws a plain title and body card while the app is in the background; when
   * Android counts the app as active the SDK draws it normally. It does NOT reach a force-stopped
   * app. The SDK cannot report it delivered until it is tapped. `system` cannot be combined with
   * `actions`, `pinned` or `data_only` (422). A `countdown` becomes text: the body starts with
   * when it ends ("Ends at 7:00 PM").
   */
  android_display?: "sdk" | "system";
}

/** OpenAPI `SegmentRules`. */
export interface SegmentRules {
  operator: "and" | "or";
  conditions: Array<{
    field: string;
    key?: string;
    op: string;
    value?: unknown;
  }>;
}

/**
 * OpenAPI `TargetingSpec`. Exactly one of `everyone`, `segment_id`, or `rules`.
 *
 * `everyone` is Everyone (Contacts with at least one Active Endpoint who are not
 * Opted out). Built-in `segment_id` values (`seg_sys_*`) use Glossary names:
 * Everyone (`seg_sys_subscribed`), New contacts (`seg_sys_new`), Recently active
 * (`seg_sys_active`), Engaged (`seg_sys_engaged`), Dormant (`seg_sys_dormant`),
 * Android contacts (`seg_sys_android`), iOS contacts (`seg_sys_ios`).
 */
export interface TargetingSpec {
  /** Everyone — Active Endpoint on the Channel and not Opted out. */
  everyone?: boolean;
  /**
   * Saved Segment UUID or built-in `seg_sys_*` (Everyone, New contacts,
   * Recently active, Engaged, Dormant, Android contacts, iOS contacts).
   */
  segment_id?: string;
  rules?: SegmentRules;
}

/**
 * OpenAPI `TargetingPreviewRequest` — TargetingSpec plus preview-only filters.
 * `platforms` and `category` are not accepted on Message create `targeting`.
 */
export interface TargetingPreviewRequest extends TargetingSpec {
  platforms?: Array<"android" | "ios">;
  category?: string;
}

/** OpenAPI `TargetingPreviewResponse`. */
export interface TargetingPreviewResponse {
  contacts: number;
  active_endpoints: number;
  android_endpoints: number;
  ios_endpoints: number;
}

export type MessageStatus =
  | "draft"
  | "scheduled"
  | "preparing"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type CampaignStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

/**
 * OpenAPI `MessageAccepted` (202 create response). A Broadcast returns status
 * `preparing` without `delivery_count` / `recipients`; read counts from
 * `push.get` once it leaves `preparing`. A Draft returns status `draft`.
 */
export interface MessageAccepted {
  message_id: string;
  channel: string;
  status: MessageStatus;
  /** Single send only. */
  delivery_count?: number;
  /** Single send only. */
  recipients?: Array<Record<string, unknown>>;
}

/** OpenAPI `MessageDetail` (GET /messages/{id}). */
export interface MessageDetail {
  message_id: string;
  status: MessageStatus;
  /** Present on Drafts for optimistic concurrency (`push.drafts.update`). */
  updated_at?: string;
  status_summary?: Record<string, unknown>;
  recipient?: Record<string, unknown> | null;
  channel?: string;
  message?: Record<string, unknown>;
  targeting?: Record<string, unknown> | null;
  timing?: Record<string, unknown>;
  attribution?: Record<string, unknown>;
  deliveries?: Array<Record<string, unknown>>;
}

/** OpenAPI cancel Message response. */
export interface MessageCancelled {
  message_id: string;
  status: "cancelled";
}

/** OpenAPI `CampaignAccepted`. */
export interface CampaignAccepted {
  campaign_id: string;
  channel: string;
  status: CampaignStatus;
  message_count?: number;
  messages: Array<{
    message_id: string;
    external_user_id: string;
    status: MessageStatus;
    delivery_count?: number;
  }>;
}

/** OpenAPI `CampaignDetail` (GET /campaigns/{id}). */
export interface CampaignDetail {
  campaign_id: string;
  channel: string;
  status: CampaignStatus;
  name?: string;
  created_at?: string;
  message_count?: number;
  message_counts: {
    scheduled: number;
    preparing: number;
    processing: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  messages: Array<{
    message_id?: string;
    external_user_id?: string;
    status?: MessageStatus;
    title?: string;
    body?: string;
    delivery_count?: number;
  }>;
}

/** OpenAPI `CampaignCancelled`. */
export interface CampaignCancelled {
  campaign_id: string;
  cancelled_count: number;
}

/** OpenAPI `MessageList` (GET /messages, including Drafts). */
export interface MessageList {
  messages: Array<Record<string, unknown>>;
  total?: number;
  limit?: number;
  offset?: number;
}

/** OpenAPI Draft archive response. */
export interface DraftArchived {
  message_id: string;
  status: "draft";
  archived?: boolean;
}

/** OpenAPI `ContactPreference`. */
export interface ContactPreference {
  category: string;
  channel: "push";
  enabled: boolean;
  updated_at?: string;
}

/** OpenAPI `ContactPreferencesResponse`. */
export interface ContactPreferencesResponse {
  contact_id?: string;
  external_user_id?: string;
  preferences: ContactPreference[];
}

/** OpenAPI `ContactOptOutResponse`. */
export interface ContactOptOutResponse {
  contact_id?: string;
  external_user_id?: string;
  channel: "push";
  opted_out: boolean;
}

/** OpenAPI `ContactCreate`. */
export interface ContactCreate {
  external_user_id: string;
  name?: string;
  locale?: string;
  timezone?: string;
  metadata?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
}

/** OpenAPI `ContactUpsert`. */
export interface ContactUpsert {
  name?: string;
  locale?: string;
  timezone?: string;
  metadata?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
}

/** OpenAPI `ContactResponse`. */
export interface ContactResponse {
  contact_id: string;
  external_user_id: string;
  updated_attributes?: string[];
}

/** OpenAPI `EndpointCreate` (body fields; `external_user_id` is the path segment). */
export interface EndpointCreate {
  channel?: "push";
  provider?: "fcm" | "apns";
  /** FCM registration token or APNs device token. */
  address: string;
  platform: "android" | "ios";
  metadata?: Record<string, unknown>;
}

/** Created Endpoint summary from OpenAPI `registerEndpoint`. */
export interface EndpointRegistered {
  endpoint_id: string;
  contact_id: string;
  channel: string;
  provider: string;
  platform: string;
}

/** OpenAPI `EndpointSummary` (list item; token omitted). */
export interface EndpointSummary {
  endpoint_id: string;
  channel: string;
  provider: string;
  platform?: string | null;
  is_active: boolean;
  created_at?: string;
  last_seen_at?: string | null;
}

/** OpenAPI `EndpointListResponse`. */
export interface EndpointListResponse {
  endpoints: EndpointSummary[];
}

/** OpenAPI deactivateEndpoint response. */
export interface EndpointDeactivated {
  status: "deactivated";
}

/** OpenAPI `ContactEndpointsDeactivated`. */
export interface ContactEndpointsDeactivated {
  external_user_id: string;
  /** Endpoints this call made Inactive. A repeat call returns 0. */
  deactivated: number;
}

/** OpenAPI `BulkAttributesItem`. A `null` Attribute value removes that Attribute. */
export interface BulkAttributesItem {
  external_user_id: string;
  attributes: Record<string, unknown>;
}

/** OpenAPI `BulkAttributesError`. One failed item. */
export interface BulkAttributesError {
  /** Position of the item in `contacts`, from 0. */
  index: number;
  external_user_id: string;
  /** Only `internal_error` items are worth retrying unchanged. */
  code: "invalid_request" | "attribute_invalid" | "internal_error";
  message: string;
}

/** OpenAPI `BulkAttributesResponse`. */
export interface BulkAttributesResponse {
  updated_count: number;
  failed_count: number;
  errors: BulkAttributesError[];
}

/** OpenAPI `SegmentCreate`. */
export interface SegmentCreate {
  name: string;
  description?: string;
  rules: SegmentRules;
}

/** OpenAPI `SegmentUpdate` — omitted fields keep their current values. */
export interface SegmentUpdate {
  name?: string;
  description?: string;
  rules?: SegmentRules;
}

/**
 * Segment list/detail shapes returned by public `/segments` routes.
 * Prefer Glossary names in product copy: Segment (not audience), Contact (not
 * user), Communication preferences (not opted-out categories).
 */
export interface SegmentSummary {
  id?: string;
  segment_id: string;
  name: string;
  description?: string;
  rules?: SegmentRules;
  status?: string;
  created_at?: string;
  updated_at?: string;
  archived_at?: string | null;
}

/** OpenAPI `SegmentDetail` — `GET /segments/{id}` includes live counts. */
export interface SegmentDetail extends SegmentSummary {
  contact_count: number;
  scheduled_message_count: number;
}

export interface SegmentCountItem {
  segment_id: string;
  contact_count: number;
  scheduled_message_count: number;
}

export interface SegmentCountsResponse {
  counts: SegmentCountItem[];
}

export interface SegmentListResponse {
  segments: SegmentSummary[];
}

export interface SegmentCreated {
  segment_id: string;
  status?: string;
  updated_at?: string;
}

export interface RequestSignalOptions {
  signal?: AbortSignal;
}

export interface SegmentListOptions extends RequestSignalOptions {
  /** When true, include archived Segments (`include_archived=true`). */
  include_archived?: boolean;
}

/**
 * Single-send targeting (OpenAPI `MessageCreate.to`).
 * Address Contacts by External user ID only.
 */
export type PushSendTo = { external_user_ids: string[] };

/** Shared Message create fields for push Single send / Broadcast. */
export interface PushMessageCreateFields {
  category?: string;
  type?: string;
  name?: string;
  priority?: "high" | "normal";
  /** Time-to-live in seconds from send time (or from `send_at` when scheduled). */
  ttl?: number;
  /** Collapse key so later sends with the same key replace earlier ones on device. */
  collapse_key?: string;
  data?: Record<string, unknown>;
  /** Absolute UTC send time. Mutually exclusive with `send_at_local`. */
  send_at?: string | null;
  /** Local wall-clock datetime without timezone. Mutually exclusive with `send_at`. */
  send_at_local?: string;
}

export interface PushSendInput extends PushMessageCreateFields {
  to: PushSendTo;
  content: PushContent;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface PushBroadcastInput extends PushMessageCreateFields {
  targeting: TargetingSpec;
  content: PushContent;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** Input for `push.previewAudience` → OpenAPI `previewTargeting`. */
export type PushPreviewAudienceInput = TargetingPreviewRequest & {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export interface PushMultiSendRecipient {
  external_user_id: string;
  content: PushContent;
  category?: string;
  type?: string;
  name?: string;
  priority?: "high" | "normal";
  /** Per-recipient TTL in seconds (OpenAPI CampaignCreate). */
  ttl?: number;
  collapse_key?: string;
  data?: Record<string, unknown>;
}

export interface PushMultiSendInput {
  recipients: [PushMultiSendRecipient, ...PushMultiSendRecipient[]];
  name?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** OpenAPI `MediaUploadResponse` (POST /media). */
export interface MediaUploadResponse {
  asset_id: string;
  /** Public URL for `content.push.image_url`. */
  url: string;
}

export type PushUploadMediaFile = Buffer | Uint8Array | Blob | string | NodeJS.ReadableStream;

export interface PushUploadMediaOptions {
  /** Declared MIME type; must be `image/jpeg` or `image/png`. */
  contentType: "image/jpeg" | "image/png";
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** Draft create fields — OpenAPI `MessageCreate` with `draft: true`. */
export interface PushDraftCreateInput extends PushMessageCreateFields {
  targeting?: TargetingSpec;
  content: PushContent;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** Draft update fields — OpenAPI `MessageDraftUpdate` (requires `updated_at`). */
export interface PushDraftUpdateInput extends PushMessageCreateFields {
  /** Optimistic concurrency token from the loaded Draft (`push.get` / list). */
  updated_at: string;
  targeting?: TargetingSpec;
  content: PushContent;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface PushDraftListOptions extends RequestSignalOptions {
  limit?: number;
  offset?: number;
}

export interface PushDraftsApi {
  /** `POST /messages` with `draft: true` → OpenAPI `createMessage`. */
  create(input: PushDraftCreateInput): Promise<MessageAccepted>;
  /** `PATCH /messages/{id}` → OpenAPI `updateDraft`. */
  update(messageId: string, input: PushDraftUpdateInput): Promise<MessageDetail>;
  /** `GET /messages?status=draft` → OpenAPI `listMessages`. */
  list(options?: PushDraftListOptions): Promise<MessageList>;
  /** `POST /messages/{id}/send` → OpenAPI `sendDraft`. */
  send(messageId: string, options?: RequestSignalOptions): Promise<MessageAccepted>;
  /** `DELETE /messages/{id}` → OpenAPI `archiveDraft`. */
  archive(messageId: string, options?: RequestSignalOptions): Promise<DraftArchived>;
}

export interface MessageDeliveryList {
  deliveries: DeliveryInspection[];
  next_cursor?: string;
}

/** Query options for `push.listDeliveries` → OpenAPI `listMessageDeliveries`. */
export interface ListMessageDeliveriesOptions extends RequestSignalOptions {
  /** Page size (1–100, default 50). */
  limit?: number;
  /** Opaque cursor from a previous `next_cursor`. */
  cursor?: string;
  /** Delivery status filter. */
  status?: string;
  platform?: "android" | "ios";
}

export interface DeliveryInspection {
  delivery_id: string;
  channel?: string;
  provider?: string;
  platform?: string | null;
  model?: string | null;
  contact_id?: string;
  external_user_id?: string | null;
  status?: string;
  attempt_count?: number;
  provider_message_id?: string | null;
  queued_at?: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  failed_at?: string | null;
  error_code?: string | null;
  error_message?: string | null;
  action_id?: string | null;
  action_clicked_at?: string | null;
}

export interface PushApi {
  /**
   * Upload a JPEG/PNG (max 1 MiB) → OpenAPI `uploadMedia` (`POST /media`).
   * Accepts Buffer, Blob, filesystem path, or Readable stream. Client checks
   * size and type; the server remains the authority.
   */
  uploadMedia(file: PushUploadMediaFile, options: PushUploadMediaOptions): Promise<MediaUploadResponse>;
  /** Single send → `POST /messages` with `to.external_user_ids`. */
  send(input: PushSendInput): Promise<MessageAccepted>;
  /** Broadcast → `POST /messages` with `targeting`. */
  broadcast(input: PushBroadcastInput): Promise<MessageAccepted>;
  /** Multi-send → `POST /campaigns` with per-Contact Contents. */
  multiSend(input: PushMultiSendInput): Promise<CampaignAccepted>;
  /** `GET /messages/{id}` → OpenAPI `getMessage`. */
  get(messageId: string, options?: RequestSignalOptions): Promise<MessageDetail>;
  /** `POST /messages/{id}/cancel` → OpenAPI `cancelMessage`. */
  cancel(messageId: string, options?: RequestSignalOptions): Promise<MessageCancelled>;
  readonly drafts: PushDraftsApi;
  /** `GET /messages/{id}/deliveries` → OpenAPI `listMessageDeliveries`. */
  listDeliveries(
    messageId: string,
    options?: ListMessageDeliveriesOptions,
  ): Promise<MessageDeliveryList>;
  /** Preview Broadcast targeting → OpenAPI `previewTargeting`. */
  previewAudience(input: PushPreviewAudienceInput): Promise<TargetingPreviewResponse>;
}


export interface CampaignsApi {
  /** `GET /campaigns/{id}` → OpenAPI `getCampaign`. */
  get(campaignId: string, options?: RequestSignalOptions): Promise<CampaignDetail>;
  /** `POST /campaigns/{id}/cancel` → OpenAPI `cancelCampaign`. */
  cancel(campaignId: string, options?: RequestSignalOptions): Promise<CampaignCancelled>;
}

export type ContactCreateInput = ContactCreate & {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export type ContactUpsertInput = ContactUpsert & {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export type EndpointRegisterInput = EndpointCreate & {
  external_user_id: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export interface ContactsEndpointsApi {
  /** `POST /contacts/{external_user_id}/endpoints` → OpenAPI `registerEndpoint`. */
  register(input: EndpointRegisterInput): Promise<EndpointRegistered>;
  /** `DELETE /endpoints/{endpoint_id}` → OpenAPI `deactivateEndpoint`. */
  deactivate(endpointId: string, options?: RequestSignalOptions): Promise<EndpointDeactivated>;
  /** `DELETE /contacts/{external_user_id}/endpoints` → OpenAPI `deactivateContactEndpoints`. */
  deactivateAll(externalUserId: string, options?: RequestSignalOptions): Promise<ContactEndpointsDeactivated>;
  /** `GET /contacts/{external_user_id}/endpoints` → OpenAPI `listContactEndpoints`. */
  list(externalUserId: string, options?: RequestSignalOptions): Promise<EndpointListResponse>;
}

export type ContactPreferencesSetInput = {
  preferences: ContactPreference[];
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export interface ContactsApi {
  /** `POST /contacts` → OpenAPI `createContact`. */
  create(input: ContactCreateInput): Promise<ContactResponse>;
  /** `PUT /contacts/{external_user_id}` → OpenAPI `upsertContact`. */
  upsert(externalUserId: string, input?: ContactUpsertInput): Promise<ContactResponse>;
  /** `PUT /contacts/{external_user_id}/opt-outs/{channel}` with `opted_out: true` → OpenAPI `putContactChannelOptOut`. */
  optOut(externalUserId: string, channel: "push", options?: RequestSignalOptions): Promise<ContactOptOutResponse>;
  /** `PUT /contacts/{external_user_id}/opt-outs/{channel}` with `opted_out: false` → OpenAPI `putContactChannelOptOut`. */
  optIn(externalUserId: string, channel: "push", options?: RequestSignalOptions): Promise<ContactOptOutResponse>;
  /** `GET /contacts/{external_user_id}/preferences` → OpenAPI `listContactPreferences`. */
  getPreferences(externalUserId: string, options?: RequestSignalOptions): Promise<ContactPreferencesResponse>;
  /** `PUT /contacts/{external_user_id}/preferences` → OpenAPI `upsertContactPreferences`. */
  setPreferences(externalUserId: string, input: ContactPreferencesSetInput): Promise<ContactPreferencesResponse>;
  readonly endpoints: ContactsEndpointsApi;
}

export interface AttributesUpsertInput {
  attributes: Record<string, unknown>;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface AttributesBulkUpsertInput {
  /** 1 to 1,000 items, applied in order. */
  contacts: BulkAttributesItem[];
  /** Lets the client retry the request by itself after a network error or 5xx. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface AttributesApi {
  /** `PUT /contacts/{external_user_id}/attributes` → OpenAPI `upsertContactAttributes`. */
  upsert(externalUserId: string, input: AttributesUpsertInput): Promise<ContactResponse>;
  /**
   * `POST /contacts/attributes/bulk` → OpenAPI `bulkUpsertContactAttributes`.
   * Resolves even when some items fail: check `failed_count` and `errors`.
   */
  bulkUpsert(input: AttributesBulkUpsertInput): Promise<BulkAttributesResponse>;
}

export type SegmentCreateInput = SegmentCreate & {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export type SegmentUpdateInput = SegmentUpdate & {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export interface SegmentsApi {
  /** `GET /segments` → OpenAPI `listSegments`. */
  list(options?: SegmentListOptions): Promise<SegmentListResponse>;
  /** `POST /segments` → OpenAPI `createSegment`. */
  create(input: SegmentCreateInput): Promise<SegmentCreated>;
  /** `GET /segments/{id}` → OpenAPI `getSegment`. */
  get(segmentId: string, options?: RequestSignalOptions): Promise<SegmentDetail>;
  /** `PUT /segments/{id}` → OpenAPI `updateSegment`. */
  update(segmentId: string, input?: SegmentUpdateInput): Promise<SegmentSummary>;
  /** `DELETE /segments/{id}` → OpenAPI `archiveSegment`. */
  archive(segmentId: string, options?: RequestSignalOptions): Promise<SegmentSummary>;
  /** `POST /segments/{id}/restore` → OpenAPI `restoreSegment`. */
  restore(segmentId: string, options?: RequestSignalOptions): Promise<SegmentSummary>;
  /** `POST /segments/counts` → OpenAPI `countSegments`. */
  counts(segmentIds: string[], options?: RequestSignalOptions): Promise<SegmentCountsResponse>;
}

export interface CreateIdentityTokenOptions {
  /** Project UUID — becomes JWT `iss` as `comraid:{projectId}`. */
  projectId: string;
  /** PEM-encoded RSA private key (PKCS#8 or PKCS#1), or a KeyObject. */
  privateKey: string | import("node:crypto").KeyObject;
  /** Key id that matches an uploaded identity verification public key. */
  kid: string;
  /**
   * Token lifetime in seconds from `iat`. Default 300 (5 minutes).
   * Must be ≤ 600 (server max).
   */
  expiresIn?: number;
}

/**
 * Mint an RS256 Identity verification JWT for mobile `login(externalUserId, jwt)`.
 * Offline helper — does not call the API. Upload the matching public key in Push settings.
 */
export function createToken(
  externalUserId: string,
  options: CreateIdentityTokenOptions,
): string;

/** @deprecated Use {@link createToken}. Kept because 0.1.0 exported it at runtime. */
export function createJwt(
  externalUserId: string,
  options: CreateIdentityTokenOptions,
): string;

export interface IdentityApi {
  createToken(externalUserId: string, options: CreateIdentityTokenOptions): string;
  /** @deprecated Use `createToken`. */
  createJwt(externalUserId: string, options: CreateIdentityTokenOptions): string;
}

export const identity: IdentityApi;

export class ComRaid {
  static readonly identity: IdentityApi;
  readonly push: PushApi;
  readonly campaigns: CampaignsApi;
  readonly contacts: ContactsApi;
  readonly attributes: AttributesApi;
  readonly segments: SegmentsApi;
  readonly identity: IdentityApi;
  constructor(options: ComRaidOptions);
  request<TResponse = unknown, TBody = unknown>(options: RequestOptions<TBody>): Promise<TResponse>;
  createIdempotencyKey(): string;
}
