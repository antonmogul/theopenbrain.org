// OPENBRAIN-67: cards, rows and stat tiles that open something on a click
// were plain boxes, so the keyboard could not reach them (opening a user to
// change their role was mouse-only) and a screen reader did not announce
// them as controls.
import { describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import BaseCard from "../BaseCard.vue";
import ListRow from "../ListRow.vue";
import StatCard from "../StatCard.vue";
import DashboardRail from "../DashboardRail.vue";

const press = (wrapper, key) => wrapper.trigger("keydown", { key });

describe("BaseCard", () => {
  it("is a button to the keyboard when interactive", async () => {
    const onClick = vi.fn();
    const card = mount(BaseCard, {
      props: { interactive: true, onClick },
      slots: { default: "Ada Byron" },
    });
    expect(card.attributes("role")).toBe("button");
    expect(card.attributes("tabindex")).toBe("0");
    await press(card, "Enter");
    await press(card, " ");
    expect(onClick).toHaveBeenCalledTimes(2);
    await press(card, "a");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("stays a plain box when it is not interactive", async () => {
    const onClick = vi.fn();
    const card = mount(BaseCard, { props: { onClick } });
    expect(card.attributes("role")).toBeUndefined();
    expect(card.attributes("tabindex")).toBeUndefined();
    await press(card, "Enter");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("leaves a key pressed inside one of its controls to that control", async () => {
    const onClick = vi.fn();
    const card = mount(BaseCard, {
      props: { interactive: true, onClick },
      slots: { default: '<input class="inner" />' },
    });
    await card.get(".inner").trigger("keydown", { key: " " });
    expect(onClick).not.toHaveBeenCalled();
  });

  it("adds no second role to a card that is already a button", () => {
    const card = mount(BaseCard, {
      props: { interactive: true, as: "button" },
    });
    expect(card.attributes("role")).toBeUndefined();
  });
});

describe("ListRow", () => {
  it("is a button to the keyboard when interactive", async () => {
    const onClick = vi.fn();
    const row = mount(ListRow, {
      props: { interactive: true, label: "The Retina", onClick },
    });
    expect(row.attributes("role")).toBe("button");
    expect(row.attributes("tabindex")).toBe("0");
    await press(row, "Enter");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stays a plain row otherwise", () => {
    const row = mount(ListRow, { props: { label: "The Retina" } });
    expect(row.attributes("role")).toBeUndefined();
  });
});

describe("StatCard", () => {
  it("is a button when it is given a click handler, and says if it is on", async () => {
    const onClick = vi.fn();
    const tile = mount(StatCard, {
      props: { label: "Professors", value: 12, pressed: true },
      attrs: { onClick },
    });
    expect(tile.attributes("role")).toBe("button");
    expect(tile.attributes("tabindex")).toBe("0");
    expect(tile.attributes("aria-pressed")).toBe("true");
    await press(tile, " ");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stays a plain figure without one", () => {
    const tile = mount(StatCard, { props: { label: "Words", value: 4407 } });
    expect(tile.attributes("role")).toBeUndefined();
    expect(tile.attributes("aria-pressed")).toBeUndefined();
  });
});

describe("DashboardRail", () => {
  it("marks the section that is open for screen readers", () => {
    const rail = mount(DashboardRail, {
      props: {
        navItems: [
          { id: "chapters", label: "Chapters" },
          { id: "users", label: "Users" },
        ],
        activeSection: "users",
      },
      global: { stubs: { "router-link": true, DashboardNavIcon: true } },
    });
    const links = rail.findAll(".rail-link");
    expect(links[0].attributes("aria-current")).toBeUndefined();
    expect(links[1].attributes("aria-current")).toBe("page");
  });
});
