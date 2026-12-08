// Single send + Broadcast with the local @comraid/node package.
import { ComRaid, ComRaidError } from "@comraid/node";

const apiKey = process.env.COMRAID_API_KEY;
if (!apiKey) {
  console.error("Set COMRAID_API_KEY (cr_sk_...).");
  process.exit(1);
}
const baseUrl = process.env.COMRAID_BASE_URL ?? "http://localhost:8080";
const externalUserId = process.env.COMRAID_EXTERNAL_USER_ID ?? "example-user";

// Optional Countdown / Pinned Notification (Android only; iOS shows an ordinary notification).
const countdownSeconds = Number(process.env.COMRAID_COUNTDOWN_SECONDS || 0);
if (!Number.isInteger(countdownSeconds) || countdownSeconds < 0 || countdownSeconds > 86400) {
  console.error("COMRAID_COUNTDOWN_SECONDS must be a whole number from 1 to 86400.");
  process.exit(1);
}
const pinned = process.env.COMRAID_PINNED === "1";

function content(body) {
  return {
    title: "ComRaid Example",
    body,
    ...(countdownSeconds > 0 && {
      countdown: { ends_at: new Date(Date.now() + countdownSeconds * 1000).toISOString() },
    }),
    // {} pins for 8h; with a countdown, the countdown end replaces that limit.
    ...(pinned && { pinned: {} }),
  };
}

const comraid = new ComRaid({ apiKey, baseUrl });

async function report(label, accepted) {
  const id = accepted.message_id;
  console.log(`${label}: accepted ${id} (${accepted.status})`);

  let message = await comraid.push.get(id);
  for (let i = 0; i < 30 && ["scheduled", "preparing", "processing"].includes(message.status); i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    message = await comraid.push.get(id);
  }
  const { total, sent, delivered, failed, skipped } = message.status_summary ?? {};
  console.log(`${label}: ${message.status}`, { total, sent, delivered, failed, skipped });

  const { deliveries } = await comraid.push.listDeliveries(id);
  for (const d of deliveries) {
    console.log(`  ${d.platform} ${d.status} ${d.error_code ?? ""} ${d.error_message ?? ""}`.trimEnd());
  }
}

async function attempt(label, create) {
  try {
    await report(label, await create());
  } catch (error) {
    if (!(error instanceof ComRaidError)) throw error;
    console.error(`${label}: ${error.status ?? ""} ${error.code ?? ""} ${error.message}`);
    process.exitCode = 1;
  }
}

console.log(`API ${baseUrl}`);

await attempt("Single send", () =>
  comraid.push.send({
    to: { external_user_ids: [externalUserId] },
    content: content("Single send from Node"),
    idempotencyKey: comraid.createIdempotencyKey(),
  }),
);

await attempt("Broadcast", () =>
  comraid.push.broadcast({
    targeting: { everyone: true },
    content: content("Broadcast from Node"),
    idempotencyKey: comraid.createIdempotencyKey(),
  }),
);
