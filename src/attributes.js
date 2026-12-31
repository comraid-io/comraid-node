import { encodePathSegment, requestOptions, requireNonEmptyString } from "./request-options.js";

const MAX_BULK_CONTACTS = 1000;

/**
 * Contact attribute methods — OpenAPI `PUT /contacts/{external_user_id}/attributes`
 * and `POST /contacts/attributes/bulk`.
 * A `null` attribute value removes that Attribute on the server.
 */
export function createAttributesApi(client) {
	return {
		upsert(externalUserId, input = {}) {
			const id = requireNonEmptyString(externalUserId, "attributes.upsert requires external_user_id");
			const { attributes, idempotencyKey, signal } = input;
			if (attributes == null || typeof attributes !== "object" || Array.isArray(attributes)) {
				throw new TypeError("attributes.upsert requires attributes");
			}
			return client.request(
				requestOptions({
					method: "PUT",
					path: `/contacts/${encodePathSegment(id)}/attributes`,
					body: { attributes },
					idempotencyKey,
					signal,
				}),
			);
		},
		bulkUpsert(input) {
			const { contacts, idempotencyKey, signal } = input ?? {};
			if (!Array.isArray(contacts) || contacts.length === 0) {
				throw new TypeError("attributes.bulkUpsert requires a non-empty contacts array");
			}
			if (contacts.length > MAX_BULK_CONTACTS) {
				throw new TypeError(`attributes.bulkUpsert accepts at most ${MAX_BULK_CONTACTS} contacts per call`);
			}
			return client.request(
				requestOptions({
					method: "POST",
					path: "/contacts/attributes/bulk",
					body: { contacts },
					idempotencyKey,
					signal,
				}),
			);
		},
	};
}
