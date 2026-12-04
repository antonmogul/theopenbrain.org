import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import WidgetFrame from "../WidgetFrame.vue";
import { CSP } from "../widgetHost";

/*
 * OPENBRAIN-79 (Stuart, 2 Dec, RetINaBox): "the 'open in new tab' button
 * doesn't seem to work, nor the 'view on github' button". A sandbox without
 * allow-popups drops every target="_blank" link. New tabs may open, and
 * escape the sandbox so GitHub and the PDF viewer run in them; nothing else
 * is loosened.
 */
describe("an uploaded widget's links", () => {
  it("open in a new tab, and the frame stays opaque and fenced", () => {
    const wrapper = mount(WidgetFrame, { props: { html: "<p>Tool</p>" } });
    const tokens = wrapper.get("iframe").attributes("sandbox").split(/\s+/);
    expect(tokens.sort()).toEqual(
      ["allow-popups", "allow-popups-to-escape-sandbox", "allow-scripts"].sort()
    );
    for (const never of [
      "allow-same-origin",
      "allow-top-navigation",
      "allow-top-navigation-by-user-activation",
      "allow-forms",
      "allow-modals",
    ])
      expect(tokens).not.toContain(never);
    expect(CSP).toContain("frame-src 'none'");
    expect(CSP).toContain("connect-src 'none'");
    expect(CSP).toContain("form-action 'none'");
    wrapper.unmount();
  });
});
