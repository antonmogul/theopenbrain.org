// Professor decision emails (OPENBRAIN-76): wording and the delivery loop,
// kept free of Deno and network code so vitest can run them
// (src/__tests__/professorMail.test.js). index.ts wires them to Supabase and
// Resend.

export type Queued = {
  invite_id: string;
  recipient: string;
  decision: "approved" | "declined" | string;
  full_name: string | null;
};

export type Settings = {
  from: string; // "The Open Brain <professors@theopenbrain.org>"
  replyTo?: string;
  siteUrl: string; // the reader's address, no trailing slash
};

export type Message = {
  from: string;
  to: string;
  subject: string;
  text: string;
  reply_to?: string;
};

const firstName = (full: string | null) =>
  (full ?? "").trim().split(/\s+/)[0] || "";

export function compose(row: Queued, settings: Settings): Message {
  const hello = firstName(row.full_name)
    ? `Hello ${firstName(row.full_name)},`
    : "Hello,";
  const site = settings.siteUrl.replace(/\/+$/, "");
  let subject: string;
  let body: string;
  if (row.decision === "approved") {
    subject = "Your professor account on The Open Brain is ready";
    body = [
      hello,
      "",
      "Your request for a professor account on The Open Brain has been approved.",
      "",
      "Sign in with this email address to open your professor dashboard, where you can create courses, invite students and follow their progress:",
      `${site}/professor`,
      "",
      "If you didn't ask for a professor account, reply to this email and let us know.",
    ].join("\n");
  } else if (row.decision === "declined") {
    subject = "Your professor account request on The Open Brain";
    body = [
      hello,
      "",
      "Thank you for asking for a professor account on The Open Brain. We weren't able to approve this request.",
      "",
      "Your reader account is unchanged, and you can keep reading every chapter:",
      `${site}/chapters`,
      "",
      "If you think this is a mistake, reply to this email.",
    ].join("\n");
  } else {
    throw new Error(`Unknown decision: ${row.decision}`);
  }
  const text = `${body}\n\nThe Open Brain\n${site}\n`;
  const message: Message = {
    from: settings.from,
    to: row.recipient,
    subject,
    text,
  };
  if (settings.replyTo) message.reply_to = settings.replyTo;
  return message;
}

export type Deps = {
  claim: (batch: number) => Promise<Queued[]>;
  finish: (inviteId: string, failure: string | null) => Promise<void>;
  // Must be idempotent per key: a retried row is sent with the same key.
  send: (message: Message, idempotencyKey: string) => Promise<void>;
};

// Claims and sends until the queue is empty or `rounds` batches are done.
// Each row is finished on its own, so one bad address never blocks the rest.
export async function drain(deps: Deps, settings: Settings, rounds = 5) {
  const result = { sent: 0, failed: 0 };
  for (let i = 0; i < rounds; i++) {
    const rows = await deps.claim(20);
    if (!rows.length) break;
    for (const row of rows) {
      try {
        await deps.send(
          compose(row, settings),
          `professor-mail-${row.invite_id}`
        );
        await deps.finish(row.invite_id, null);
        result.sent++;
      } catch (error) {
        await deps.finish(
          row.invite_id,
          String((error as Error)?.message ?? error)
        );
        result.failed++;
      }
    }
  }
  return result;
}
