# Examples

## `send-push.mjs`

Sends one Single send and one Broadcast (everyone) using the local
`@comraid/node` source, then prints each Message status and its Deliveries.
Requires Node.js 20+ and a running API and push worker.

```bash
COMRAID_API_KEY=cr_sk_... node examples/send-push.mjs
```

| Env | Default |
|-----|---------|
| `COMRAID_API_KEY` | required (backend-only secret key) |
| `COMRAID_BASE_URL` | `http://localhost:8080` |
| `COMRAID_EXTERNAL_USER_ID` | `example-user` |
| `COMRAID_COUNTDOWN_SECONDS` | unset; `1`-`86400` sends a Countdown Notification |
| `COMRAID_PINNED` | unset; `1` sends a Pinned Notification |

Countdown and Pinned apply to both sends and are Android only: iOS shows an
ordinary notification. Pinned is best effort (Android 14+ users can usually
swipe it away).

```bash
COMRAID_API_KEY=cr_sk_... COMRAID_COUNTDOWN_SECONDS=300 COMRAID_PINNED=1 node examples/send-push.mjs
```

The Single send needs a Contact with that `external_user_id` and an Active push
Endpoint. The Broadcast reaches every such Contact in the Project, so run it only
against a test Project.

Without FCM / APNs credentials in the Project, Deliveries end as `failed` with
`provider_config_error`.
