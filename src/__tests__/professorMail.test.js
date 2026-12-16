// Professor decision emails (OPENBRAIN-76): the wording and the delivery loop
// of the professor-mail Edge Function, without Deno or the network.
import { describe, expect, it } from "vitest";
import {
  compose,
  drain,
} from "../../supabase/functions/professor-mail/mail.ts";

const settings = {
  from: "The Open Brain <professors@example.test>",
  replyTo: "privacy@example.test",
  siteUrl: "https://book.example.test/",
};
const row = (decision, extra = {}) => ({
  invite_id: "11111111-1111-1111-1111-111111111111",
  recipient: "ada@example.test",
  decision,
  full_name: "Ada Lovelace",
  ...extra,
});

describe("compose", () => {
  it("tells an approved applicant where their dashboard is", () => {
    const m = compose(row("approved"), settings);
    expect(m).toMatchObject({
      from: settings.from,
      to: "ada@example.test",
      reply_to: "privacy@example.test",
      subject: "Your professor account on The Open Brain is ready",
    });
    expect(m.text).toMatch(/^Hello Ada,/);
    expect(m.text).toContain("https://book.example.test/professor\n");
  });

  it("tells a declined applicant their reader account is unchanged", () => {
    const m = compose(row("declined", { full_name: null }), settings);
    expect(m.subject).toBe("Your professor account request on The Open Brain");
    expect(m.text).toMatch(/^Hello,\n/);
    expect(m.text).toContain("weren't able to approve");
    expect(m.text).toContain("https://book.example.test/chapters");
    expect(m.text).not.toContain("/professor\n");
  });

  it("never carries an invitation token and refuses unknown decisions", () => {
    expect(compose(row("approved"), settings).text).not.toMatch(/join\//);
    expect(() => compose(row("maybe"), settings)).toThrow(/Unknown/);
  });

  it("leaves reply-to out when none is set", () => {
    const m = compose(row("approved"), { ...settings, replyTo: undefined });
    expect(m).not.toHaveProperty("reply_to");
  });
});

describe("drain", () => {
  it("sends each row once with a stable key and finishes failures apart", async () => {
    const queue = [
      [row("approved"), row("declined", { invite_id: "2", recipient: "bad" })],
      [],
    ];
    const sent = [];
    const finished = [];
    const result = await drain(
      {
        claim: async () => queue.shift() ?? [],
        send: async (message, key) => {
          if (message.to === "bad") throw new Error("Resend 422: invalid to");
          sent.push(key);
        },
        finish: async (id, failure) => finished.push([id, failure]),
      },
      settings
    );
    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(sent).toEqual([
      "professor-mail-11111111-1111-1111-1111-111111111111",
    ]);
    expect(finished).toEqual([
      ["11111111-1111-1111-1111-111111111111", null],
      ["2", "Resend 422: invalid to"],
    ]);
  });

  it("stops after the given number of rounds", async () => {
    let claims = 0;
    await drain(
      {
        claim: async () => (claims++, [row("approved")]),
        send: async () => {},
        finish: async () => {},
      },
      settings,
      3
    );
    expect(claims).toBe(3);
  });
});
