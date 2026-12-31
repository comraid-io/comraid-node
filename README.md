# `@comraid/node`

Node.js client for the ComRaid API. Push Channel methods are thin clients over REST: **Single send** and **Broadcast** create **Messages** (`/messages`); on the push Channel those are **Notifications**. A Notification reaches many Contacts; each Contact's copy is a **Delivery**. **Multi-send** creates a **Campaign** (`/campaigns`). Contacts are addressed by `external_user_id` via Endpoints / Subscriptions. The SDK sets `channel: push` and nests push Content under `content.push`.

Canonical long-form docs (Install, Getting started, Method reference): [docs.comraid.io/sdks/node](https://docs.comraid.io/sdks/node). This README stays at method-reference parity with that page.

API keys (`cr_sk_…`) are **backend-only** — never ship them in a mobile or browser app. Use an App ID with the mobile SDKs instead.

## Install

```bash
pnpm add @comraid/node
# or: npm install @comraid/node
```

Requires Node.js 20+. The package ships ESM and CommonJS builds, each with its own types, so both of these work:

```js
import { ComRaid } from "@comraid/node"; // ESM
const { ComRaid } = require("@comraid/node"); // CommonJS
```

If one process loads both builds, each has its own classes. Check `error.name` or `error.code` there instead of `instanceof ComRaidError`.

## Getting started

```js
import { ComRaid } from "@comraid/node";

const comraid = new ComRaid({
  apiKey: process.env.COMRAID_API_KEY,
  // baseUrl defaults to https://api.comraid.io
});

// Single send — named Contacts by External user ID
await comraid.push.send({
  to: { external_user_ids: ["user_a", "user_b"] },
  content: { title: "Hello", body: "World" },
  idempotencyKey: comraid.createIdempotencyKey(),
});

// Rich push fields (OpenAPI `content.push`) — optional; nested under content.push as-is.
// `deep_link` is delivered to devices as `cr_deep_link` in FCM/APNs data.
await comraid.push.send({
  to: { external_user_ids: ["user_a"] },
  content: {
    title: "Order shipped",
    body: "Your package is on the way",
    deep_link: "myapp://orders/42",
    sound: "shipping",
    subtitle: "Tracking update",
    badge: 3,
    thread_id: "orders",
  },
});

// Countdown and Pinned Notifications — see "Countdown and Pinned" below
await comraid.push.send({
  to: { external_user_ids: ["user_a"] },
  content: {
    title: "Sale ends soon",
    body: "Last hour",
    countdown: { ends_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
    pinned: {},
  },
});

// Broadcast — Segment, ad-hoc rules, or everyone
await comraid.push.broadcast({
  targeting: { everyone: true },
  content: { title: "Hello", body: "Everyone" },
});

// Multi-send — per-Contact Contents → Campaign
await comraid.push.multiSend({
  recipients: [
    { external_user_id: "user_a", content: { title: "Hi A", body: "Welcome A" } },
    { external_user_id: "user_b", content: { title: "Hi B", body: "Welcome B" } },
  ],
});

// Contacts + attributes
await comraid.contacts.create({
  external_user_id: "user_a",
  name: "Ada",
  attributes: { plan: "pro" },
});
await comraid.contacts.upsert("user_a", { locale: "en-US" });
await comraid.attributes.upsert("user_a", { attributes: { seats: 3 } });

// Notification status / cancel (REST /messages)
const detail = await comraid.push.get(messageId);
await comraid.push.cancel(messageId);

// Drafts
const draft = await comraid.push.drafts.create({
  targeting: { everyone: true },
  content: { title: "Later", body: "Save for review" },
});
const loaded = await comraid.push.get(draft.message_id);
await comraid.push.drafts.update(draft.message_id, {
  updated_at: loaded.updated_at,
  targeting: { everyone: true },
  content: { title: "Later", body: "Edited" },
});
await comraid.push.drafts.send(draft.message_id);

// Campaigns
await comraid.campaigns.get(campaignId);
await comraid.campaigns.cancel(campaignId);

// Opt-out / preferences
await comraid.contacts.optOut("user_a", "push");
await comraid.contacts.setPreferences("user_a", {
  preferences: [{ category: "promo", channel: "push", enabled: false }],
});

// Segments (full CRUD + restore)
const { segments } = await comraid.segments.list();
const rules = {
  operator: "and",
  conditions: [{ field: "attr.plan", op: "eq", value: "pro" }],
};
const created = await comraid.segments.create({ name: "Pro Contacts", rules });
await comraid.segments.get(created.segment_id);
await comraid.segments.update(created.segment_id, {
  name: "Pro Contacts (v2)",
  rules,
});
await comraid.segments.archive(created.segment_id);
await comraid.segments.restore(created.segment_id);

// Preview Broadcast targeting without creating a Message
const preview = await comraid.push.previewAudience({
  everyone: true,
  platforms: ["android", "ios"],
});
```

Further Channels can land as additive namespaces (for example `comraid.whatsapp.send`) without changing push.

Types in `src/index.d.ts` track the public OpenAPI document (`server/src/openapi/openapi.yaml`). `test/openapi-types.test.js` asserts the schema and `operationId` names the SDK claims still exist (set `COMRAID_OPENAPI` if the sibling server checkout is not discoverable).

---

## Method reference

Grouped by lifecycle. Depth: signature, purpose, parameters, returns. Clustered examples live under [Getting started](#getting-started).

### Configure / client

#### `new ComRaid(options)`

Constructs a client. By default builds a [`FetchTransport`](#fetchtransportoptions) from `apiKey` / `baseUrl`. Pass a custom `transport` instead when you need a different HTTP stack.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `options.apiKey` | `string` | yes\* | Project API key (`cr_sk_…`). Backend only. |
| `options.baseUrl` | `string` | no | API origin (no trailing slash required). Defaults to `https://api.comraid.io`. |
| `options.fetch` | `typeof fetch` | no | Override `globalThis.fetch`. |
| `options.timeoutMs` | `number` | no | Per-attempt timeout; default `15000`. |
| `options.maxRetries` | `number` | no | Retries after the first attempt; `0`–`10`, default `2`. |
| `options.transport` | `Transport` | yes\* | Custom transport; mutually exclusive with the Fetch options above. |

\*Either `apiKey` **or** `transport`.

**Returns:** `ComRaid` with `push`, `campaigns`, `contacts`, `attributes`, `segments`, `identity`, `request`, and `createIdempotencyKey`.

#### `comraid.createIdempotencyKey()`

Generates a UUID suitable for the `Idempotency-Key` header on mutating requests.

**Returns:** `string`

#### `identity.createToken(externalUserId, options)`

Offline helper that mints an RS256 Identity verification JWT for mobile `login(externalUserId, jwt)`. Also available as `ComRaid.identity.createToken` / `comraid.identity.createToken`. Does not call the API — upload the matching public key under Push settings. Identity verification stays optional per project; skip this when the required toggle is off. See [docs Authentication](https://docs.comraid.io/authentication).

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | Contact `external_user_id` (JWT `sub` + `external_user_id`). |
| `options.projectId` | `string` | yes | Project UUID → `iss` `comraid:{projectId}`. |
| `options.privateKey` | `string \| KeyObject` | yes | PEM RSA private key (PKCS#8 or PKCS#1). |
| `options.kid` | `string` | yes | Key id matching an uploaded identity public key. |
| `options.expiresIn` | `number` | no | Lifetime in seconds from `iat`. Default `300`; max `600`. |

**Returns:** `string` — compact JWT (`aud=comraid:identity`).

```js
import { identity } from "@comraid/node";
import { readFileSync } from "node:fs";

const jwt = identity.createToken("user_123", {
  projectId: process.env.COMRAID_PROJECT_ID,
  privateKey: readFileSync("./comraid-identity.pem", "utf8"),
  kid: process.env.COMRAID_IDENTITY_KID,
  expiresIn: 300,
});
// App: ComRaid.login("user_123", jwt)
```

#### `comraid.request(options)`

Generic authenticated request. Use for OpenAPI operations the SDK does not wrap (see [Not wrapped](#not-wrapped)). Mutating methods are retried only when `idempotencyKey` is set (or the HTTP method is inherently idempotent: GET/HEAD/OPTIONS/PUT/DELETE).

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `options.method` | `HttpMethod` | no | Default `GET`. |
| `options.path` | `` `/${string}` `` | yes | Path under `baseUrl` (must start with `/`). |
| `options.query` | `Record<string, QueryValue>` | no | Query string values. |
| `options.body` | `unknown` | no | JSON body, or `FormData` / `Blob` for multipart (not JSON-encoded). |
| `options.headers` | `HeadersInit` | no | Extra headers (Authorization is set by the transport). |
| `options.idempotencyKey` | `string` | no | Sent as `Idempotency-Key`. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<TResponse>` — parsed JSON body (or empty for no-content responses).

#### `FetchTransport`

Default HTTP transport: bearer auth, JSON encode/decode (or multipart for `FormData` / `Blob`), timeouts, cancellation, bounded retries, and `Retry-After` handling.

```ts
new FetchTransport(options: FetchTransportOptions)
request<TResponse>(options: RequestOptions): Promise<TResponse>
```

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `options.apiKey` | `string` | yes | Bearer token. |
| `options.baseUrl` | `string` | no | API origin. Defaults to `https://api.comraid.io`. |
| `options.fetch` | `typeof fetch` | no | Fetch implementation. |
| `options.timeoutMs` | `number` | no | Default `15000`. |
| `options.maxRetries` | `number` | no | Default `2`. |

Implement `Transport.request` yourself if you inject a custom `transport` into `ComRaid`.

### Send (push Notifications)

Helpers set `channel: push` and nest caller Content under `content.push`. Full HTTP shapes: [API Reference](https://docs.comraid.io/api-reference).

#### `comraid.push.send(input)` → OpenAPI `createMessage` (Single send)

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.to` | `PushSendTo` | yes | `external_user_ids` (named Contacts). `endpoint_ids` is rejected. |
| `input.content` | `PushContent` | yes | Push title/body and optional rich fields, including [`countdown` / `pinned`](#countdown-and-pinned). |
| `input.category` | `string` | no | Notification category. |
| `input.type` | `string` | no | Message type label. |
| `input.name` | `string` | no | Dashboard / reporting name. |
| `input.priority` | `"high" \| "normal"` | no | Delivery priority. |
| `input.ttl` | `number` | no | Time-to-live in seconds from send time (or from `send_at` when scheduled). |
| `input.collapse_key` | `string` | no | Collapse key so later sends with the same key replace earlier ones on device. |
| `input.data` | `Record<string, unknown>` | no | Custom data object. |
| `input.send_at` | `string \| null` | no | Absolute UTC send time (ISO 8601). Mutually exclusive with `send_at_local`. |
| `input.send_at_local` | `string` | no | Local wall-clock datetime without timezone. Mutually exclusive with `send_at`. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageAccepted>` (`message_id`, `status`, …).

#### Countdown and Pinned

Optional `PushContent` fields for one-shot Notifications. They work with Single send, Broadcast, Multi-send (per recipient), Drafts, and Data-only Notifications. The SDK passes them through; the server validates them.

| Field | Shape | Android | iOS |
|-------|-------|---------|-----|
| `content.countdown` | `{ ends_at: string }` | Live countdown to `ends_at`; the Notification is removed at zero. | Live Activity with a ticking countdown on iOS 17.2+ when the app has the ComRaid widget; otherwise an ordinary notification. |
| `content.pinned` | `{ until?: string }` | Best effort: asks that it not be dismissed. Android 14+ still lets users swipe it away in most cases. It is not re-posted. | Ignored. |

- Times are RFC3339, after send time (`send_at` when scheduled, else now) and at most 24 hours after it.
- `pinned: {}` pins for 8 hours after send time.
- A tap (body or action button), the time limit, or the app removes a Pinned Notification.
- You can combine them; the countdown end then replaces the pinned limit.
- With `send_at_local`, `countdown` and `pinned.until` are rejected; `pinned: {}` is allowed.
- With a countdown, the effective `ttl` is the smaller of `ttl` (or its default) and the time from send to `ends_at`. `ttl: 0` stays `0`.
- Sending a Draft whose times are no longer valid fails with a validation error.
- For Data-only Notifications, they take effect when the app calls `presentNotification`.
- Not for In-app messages. A Notification cannot be updated after it is sent.
- Older mobile SDKs show an ordinary notification. On iOS a device gets one notification: the Live Activity when it can start one, else the ordinary alert.

#### `comraid.push.broadcast(input)` → OpenAPI `createMessage` (Broadcast)

Same optional fields as `send`, except targeting is `targeting` instead of `to`.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.targeting` | `TargetingSpec` | yes | Exactly one of `everyone`, `segment_id`, or `rules`. |
| `input.content` | `PushContent` | yes | Push Content. |
| … | | | Same optional fields as `push.send` (`ttl`, `collapse_key`, `send_at` / `send_at_local`, …). |

**Returns:** `Promise<MessageAccepted>` with `message_id` and status `preparing` (or `scheduled`). ComRaid builds recipients in the background, so there is no `delivery_count` and no 10,000-Contact cap. Read counts with `push.get` once the status leaves `preparing`; a Segment that matches nobody ends as `failed`.

#### `comraid.push.multiSend(input)` → OpenAPI `createCampaign`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.recipients` | `PushMultiSendRecipient[]` | yes | Non-empty; each entry has `external_user_id` + `content` (and optional per-recipient `ttl`, `collapse_key`, …). |
| `input.name` | `string` | no | Campaign name. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<CampaignAccepted>` (`campaign_id`, per-Message statuses, …).

#### `comraid.push.uploadMedia(file, options)` → OpenAPI `uploadMedia`

Multipart upload of a JPEG or PNG (max 1 MiB) for `content.push.image_url`. The client checks size and type; the server remains the authority.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | `Buffer \| Uint8Array \| Blob \| string \| Readable` | yes | Image bytes, Blob, filesystem path, or Readable stream. |
| `options.contentType` | `"image/jpeg" \| "image/png"` | yes | Declared MIME type. |
| `options.idempotencyKey` | `string` | no | Idempotency key. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MediaUploadResponse>` (`asset_id`, public `url`).

```js
const { url } = await comraid.push.uploadMedia(imageBuffer, {
  contentType: "image/png",
});
await comraid.push.send({
  to: { external_user_ids: ["user_a"] },
  content: { title: "Hi", body: "With image", image_url: url },
});
```

#### `comraid.push.get(messageId, options?)` → OpenAPI `getMessage`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Message id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageDetail>` — `status` is one of `draft`, `scheduled`, `preparing`, `processing`, `completed`, `failed`, `cancelled`. A `completed` Message can still report failed and skipped counts. A Notification reaches many Contacts; each Contact's copy is a Delivery (see `deliveries` / `status_summary`).

#### `comraid.push.cancel(messageId, options?)` → OpenAPI `cancelMessage`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Message id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageCancelled>`. Cancel works while the Message is `scheduled`, `preparing`, or `processing`; finished statuses reject with a 409 conflict. Cancel does not apply to Drafts.

#### `comraid.push.listDeliveries(messageId, options?)` → OpenAPI `listMessageDeliveries`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Message id. |
| `options.limit` | `number` | no | Page size (1–100, default 50). |
| `options.cursor` | `string` | no | Opaque cursor from a previous `next_cursor`. |
| `options.status` | `string` | no | Delivery status filter. |
| `options.platform` | `"android" \| "ios"` | no | Platform filter. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageDeliveryList>` — `deliveries` plus optional `next_cursor`. Row shape includes Contact (`external_user_id`), Endpoint (`platform`, `model`), status, and `error_code` / `error_message` for failed/skipped.

#### `comraid.push.previewAudience(input)` → OpenAPI `previewTargeting`

Evaluates Broadcast targeting without creating a Message. Preview-only `platforms` filters endpoint counts; `category` applies the same offerability filter as Broadcast create.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.everyone` / `segment_id` / `rules` | `TargetingSpec` fields | yes\* | Exactly one targeting selector. |
| `input.platforms` | `("android" \| "ios")[]` | no | Preview-only platform filter (not accepted on Message create `targeting`). |
| `input.category` | `string` | no | Notification Category slug for preference filtering. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

\*Exactly one of `everyone`, `segment_id`, or `rules`.

**Returns:** `Promise<TargetingPreviewResponse>` (`contacts`, `active_endpoints`, `android_endpoints`, `ios_endpoints`).

### Drafts

Draft helpers set `draft: true` / nest Content like other push methods. REST paths stay under `/messages`.

#### `comraid.push.drafts.create(input)` → OpenAPI `createMessage` (Draft)

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.content` | `PushContent` | yes | Title and body required for Drafts. |
| `input.targeting` | `TargetingSpec` | no | Everyone or `segment_id` (Segment may be empty). |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |
| … | | | Same optional Message fields as `push.broadcast` (`category`, `ttl`, …). |

**Returns:** `Promise<MessageAccepted>` with status `draft`.

#### `comraid.push.drafts.update(messageId, input)` → OpenAPI `updateDraft`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Draft Message id. |
| `input.updated_at` | `string` | yes | Optimistic concurrency token from `push.get` / list. |
| `input.content` | `PushContent` | yes | Push Content. |
| `input.targeting` | `TargetingSpec` | no | Audience. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageDetail>`. Stale `updated_at` returns 409.

#### `comraid.push.drafts.list(options?)` → OpenAPI `listMessages`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `options.limit` | `number` | no | Page size (1–100). |
| `options.offset` | `number` | no | Offset. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageList>` for `status=draft` only.

#### `comraid.push.drafts.send(messageId, options?)` → OpenAPI `sendDraft`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Draft Message id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<MessageAccepted>` after full validation; same row moves to `scheduled` / `preparing`.

#### `comraid.push.drafts.archive(messageId, options?)` → OpenAPI `archiveDraft`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `messageId` | `string` | yes | Draft Message id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<DraftArchived>`.

### Campaigns

#### `comraid.campaigns.get(campaignId, options?)` → OpenAPI `getCampaign`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `campaignId` | `string` | yes | Campaign id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<CampaignDetail>` including child Messages and `message_counts`.

#### `comraid.campaigns.cancel(campaignId, options?)` → OpenAPI `cancelCampaign`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `campaignId` | `string` | yes | Campaign id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<CampaignCancelled>`. Cancels each child Message that is `scheduled`, `preparing`, or `processing`.

### Contacts and attributes

#### `comraid.contacts.create(input)` → OpenAPI `createContact`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.external_user_id` | `string` | yes | External user ID. |
| `input.name` | `string` | no | Display name. |
| `input.locale` | `string` | no | Locale Property. |
| `input.timezone` | `string` | no | Timezone Property. |
| `input.metadata` | `Record<string, unknown>` | no | Opaque metadata. |
| `input.attributes` | `Record<string, unknown>` | no | Initial Attributes. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactResponse>`

#### `comraid.contacts.upsert(externalUserId, input?)` → OpenAPI `upsertContact`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID path segment. |
| `input` | `ContactUpsert` + keys | no | Partial Contact fields (`name`, `locale`, `timezone`, `metadata`, `attributes`) plus optional `idempotencyKey` / `signal`. |

**Returns:** `Promise<ContactResponse>`

#### `comraid.contacts.optOut(externalUserId, channel, options?)` → OpenAPI `putContactChannelOptOut`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. |
| `channel` | `"push"` | yes | Channel to opt out of (V1: `push` only). |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactOptOutResponse>` with `opted_out: true`.

#### `comraid.contacts.optIn(externalUserId, channel, options?)` → OpenAPI `putContactChannelOptOut`

Same parameters as `optOut`. Clears the Channel opt-out (`opted_out: false`).

#### `comraid.contacts.getPreferences(externalUserId, options?)` → OpenAPI `listContactPreferences`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactPreferencesResponse>`.

#### `comraid.contacts.setPreferences(externalUserId, input)` → OpenAPI `upsertContactPreferences`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. |
| `input.preferences` | `ContactPreference[]` | yes | Category / channel / enabled rows. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactPreferencesResponse>`.

#### `comraid.contacts.endpoints.register(input)` → OpenAPI `registerEndpoint`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.external_user_id` | `string` | yes | External user ID path segment. |
| `input.address` | `string` | yes | FCM registration token or APNs device token. |
| `input.platform` | `"android" \| "ios"` | yes | Endpoint platform. |
| `input.provider` | `"fcm" \| "apns"` | no | Defaults from platform when omitted. |
| `input.channel` | `"push"` | no | Only `push` is supported. |
| `input.metadata` | `Record<string, unknown>` | no | For APNs include `apns_environment`. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<EndpointRegistered>`

```js
await comraid.contacts.endpoints.register({
  external_user_id: "user_a",
  address: "fcm-or-apns-token",
  platform: "android",
  provider: "fcm",
});
```

#### `comraid.contacts.endpoints.list(externalUserId, options?)` → OpenAPI `listContactEndpoints`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<EndpointListResponse>` (`{ endpoints: EndpointSummary[] }`). Provider tokens are omitted.

#### `comraid.contacts.endpoints.deactivate(endpointId, options?)` → OpenAPI `deactivateEndpoint`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `endpointId` | `string` | yes | Endpoint id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<EndpointDeactivated>` (`{ status: "deactivated" }`).

#### `comraid.contacts.endpoints.deactivateAll(externalUserId, options?)` → OpenAPI `deactivateContactEndpoints`

Makes every Active Endpoint of a Contact Inactive, for offboarding or a revoked session. Safe to repeat.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. An unknown one rejects with a 404. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactEndpointsDeactivated>` (`{ external_user_id, deactivated }`).

```js
const { deactivated } = await comraid.contacts.endpoints.deactivateAll("user_a");
```

#### `comraid.attributes.upsert(externalUserId, input)` → OpenAPI `upsertContactAttributes`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `externalUserId` | `string` | yes | External user ID. |
| `input.attributes` | `Record<string, unknown>` | yes | Attribute map to upsert. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<ContactResponse>`

#### `comraid.attributes.bulkUpsert(input)` → OpenAPI `bulkUpsertContactAttributes`

Writes Attributes for up to 1,000 Contacts in one request, creating Contacts that do not exist yet. Items are applied in order. Split larger lists into several calls.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.contacts` | `BulkAttributesItem[]` | yes | 1 to 1,000 `{ external_user_id, attributes }` items. A `null` value removes that Attribute. |
| `input.idempotencyKey` | `string` | no | Lets the client retry by itself after a network error or 5xx. Repeating a batch is safe. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<BulkAttributesResponse>` (`{ updated_count, failed_count, errors }`). It resolves even when some items fail, so check `errors`.

```js
const { errors } = await comraid.attributes.bulkUpsert({
  contacts: [
    { external_user_id: "user_a", attributes: { plan: "pro" } },
    { external_user_id: "user_b", attributes: { plan: "free", trial: null } },
  ],
  idempotencyKey: comraid.createIdempotencyKey(),
});
for (const error of errors) {
  console.error(error.external_user_id, error.code, error.message);
}
```

### Segments

#### `comraid.segments.list(options?)` → OpenAPI `listSegments`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentListResponse>` (`{ segments: SegmentSummary[] }`).

#### `comraid.segments.create(input)` → OpenAPI `createSegment`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `input.name` | `string` | yes | Segment name. |
| `input.rules` | `SegmentRules` | yes | `operator` + `conditions`. |
| `input.description` | `string` | no | Description. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentCreated>`

#### `comraid.segments.get(segmentId, options?)` → OpenAPI `getSegment`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `segmentId` | `string` | yes | Segment id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentSummary>`

#### `comraid.segments.update(segmentId, input)` → OpenAPI `updateSegment`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `segmentId` | `string` | yes | Segment id. |
| `input.name` | `string` | yes | Name. |
| `input.rules` | `SegmentRules` | yes | Rules. |
| `input.description` | `string` | no | Description. |
| `input.idempotencyKey` | `string` | no | Idempotency key. |
| `input.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentSummary>`

#### `comraid.segments.archive(segmentId, options?)` → OpenAPI `archiveSegment`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `segmentId` | `string` | yes | Segment id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentSummary>`

#### `comraid.segments.restore(segmentId, options?)` → OpenAPI `restoreSegment`

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `segmentId` | `string` | yes | Segment id. |
| `options.signal` | `AbortSignal` | no | Cancellation. |

**Returns:** `Promise<SegmentSummary>`

---

## Errors

Thrown by `FetchTransport` / `request` (and thus every namespace helper):

| Type | When | Notable fields |
|------|------|----------------|
| `ComRaidError` | Non-OK HTTP response, invalid JSON on success, or normalized transport failures | `code?`, `status?`, `requestId?`, `retryable`, `details?` |
| `ComRaidTimeoutError` | Per-attempt timeout (`timeoutMs`) | extends `ComRaidError`; `timeoutMs`; `code: "TIMEOUT"`; `retryable: true` |

Retryable HTTP statuses include `408`, `425`, `429`, and `5xx`. **`409` is never retried** (permanent conflicts such as `idempotency_conflict`). Mutating non-idempotent methods (e.g. POST without `idempotencyKey`) are **not** retried.

```js
import { ComRaid, ComRaidError, ComRaidTimeoutError } from "@comraid/node";

try {
  await comraid.push.send({ /* … */ });
} catch (err) {
  if (err instanceof ComRaidTimeoutError) {
    // timed out; may retry with a fresh idempotency key if appropriate
  } else if (err instanceof ComRaidError && err.retryable) {
    // transient API / network failure
  } else {
    throw err;
  }
}
```

---

## Not wrapped

These public OpenAPI `operationId`s have **no** dedicated helper. Call them with [`request()`](#comraidrequestoptions) or raw HTTP, and use the [API Reference](https://docs.comraid.io/api-reference) for schemas. Mobile routes are intended for App ID clients (Android / iOS / React Native SDKs), not this API-key package.

| Tag | operationId | Method + path |
|-----|-------------|----------------|
| Ops | `healthz` | `GET /healthz` |
| Ops | `readyz` | `GET /readyz` |
| Contacts | `listContactOptOuts` | `GET /contacts/{external_user_id}/opt-outs` |
| Deliveries | `markDeliveryDelivered` | `POST /deliveries/{id}/delivered` |
| Deliveries | `markDeliveryOpened` | `POST /deliveries/{id}/opened` |
| Mobile | `mobileListCategories` | `GET /mobile/notification-categories` |
| Mobile | `mobileRegisterSubscription` | `POST /mobile/subscriptions` |
| Mobile | `mobileSubscriptionLogin` | `POST /mobile/subscriptions/{id}/login` |
| Mobile | `mobileReplaceSubscriptionToken` | `POST /mobile/subscriptions/{id}/token` |
| Mobile | `mobileSubscriptionSession` | `POST /mobile/subscriptions/{id}/session` |
| Mobile | `mobileSubscriptionLogout` | `POST /mobile/subscriptions/{id}/logout` |
| Mobile | `mobileSubscriptionOptOut` | `POST /mobile/subscriptions/{id}/opt-out` |
| Mobile | `mobileSubscriptionOptIn` | `POST /mobile/subscriptions/{id}/opt-in` |
| Mobile | `mobileSubscriptionUpsertAttributes` | `PUT /mobile/subscriptions/{id}/attributes` |

Wrapped elsewhere in this package: `createContact`, `upsertContact`, `upsertContactAttributes`, `bulkUpsertContactAttributes` (via `attributes.bulkUpsert`), `deactivateContactEndpoints` (via `contacts.endpoints.deactivateAll`), `listContactPreferences` / `upsertContactPreferences` (via `contacts.getPreferences` / `setPreferences`), `putContactChannelOptOut` (via `contacts.optOut` / `optIn`), `createMessage` (via `push.send` / `push.broadcast` / `push.drafts.create`), `listMessages` / `updateDraft` / `sendDraft` / `archiveDraft` (via `push.drafts.*`), `getMessage` / `cancelMessage` (via `push.get` / `push.cancel`), `createCampaign` (via `push.multiSend`), `getCampaign` / `cancelCampaign` (via `campaigns.get` / `cancel`), `uploadMedia` (via `push.uploadMedia`), `previewTargeting` (via `push.previewAudience`), and all six Segment operations.
