import { describe, expect, it } from "vitest";
import { plainError } from "../plainError.mjs";

const api = (status, body) =>
  Object.assign(new Error(`API Error ${status}: ${body}`), {
    status,
    response: body,
  });

describe("plainError", () => {
  it("keeps the editor's own words", () => {
    expect(plainError(new Error("This paragraph no longer exists."))).toBe(
      "This paragraph no longer exists."
    );
  });

  it("never shows the server's reply", () => {
    const said = plainError(api(500, '{"message":"deadlock detected"}'));
    expect(said).toBe("That didn't save. Check your connection and try again.");
    expect(plainError(api(409, '{"code":"23505"}'), "Couldn't add it.")).toBe(
      "Couldn't add it."
    );
  });

  it("puts a dropped connection in plain words", () => {
    for (const message of [
      "Failed to fetch",
      "NetworkError when attempting to fetch resource.",
      "Load failed",
    ])
      expect(plainError(new TypeError(message))).toContain(
        "Check your connection"
      );
  });

  it("says when the session has ended, and to keep the text", () => {
    for (const err of [
      api(401, '{"message":"JWT expired"}'),
      new Error("No access token available"),
    ])
      expect(plainError(err)).toContain("signed out");
  });

  it("says when the account isn't allowed", () => {
    for (const err of [
      api(403, '{"code":"42501","message":"permission denied"}'),
      api(400, '{"code": "42501","message":"Only creators can move blocks"}'),
    ])
      expect(plainError(err)).toBe(
        "Your account isn't allowed to change this chapter."
      );
  });

  it("has words for an error with none", () => {
    expect(plainError(null)).toContain("didn't save");
    expect(plainError(new Error(""), "Couldn't add the video.")).toBe(
      "Couldn't add the video."
    );
  });
});
