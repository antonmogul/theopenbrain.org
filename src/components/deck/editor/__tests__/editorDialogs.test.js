/*
 * The deck editor's dialogs (OPENBRAIN-129 review): Problems keeps focus in
 * the dialog when Renumber clears its own button; New deck keeps Create
 * enabled and sends an invalid Create to the field to fix; Share says
 * "copied" only when the link is on the clipboard.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import DeckProblems from "../DeckProblems.vue";
import NewDeckDialog from "../NewDeckDialog.vue";
import DeckShareDialog from "../DeckShareDialog.vue";
import DeckLecturesDialog from "../DeckLecturesDialog.vue";
import { SHARE_ROWS } from "@/stories/deckFixtures.js";
import { lectureSessionsSource } from "@/stories/lectureFixtures.js";
import {
  heldUntilIso,
  lectureErrorMessage,
  nextWeekdayIso,
  todayIso,
} from "@/composables/useLectureSessions";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const ENTRIES = [
  { id: "a", label: "A", layout: "section", props: { title: "A" } },
  { id: "b", label: "B", layout: "section", props: { title: "B" } },
];
const eyebrow = {
  slideId: "b",
  path: "props.eyebrow",
  level: "warn",
  code: "W_EYEBROW",
  message: "Numbered 03 on slide 2.",
};
const other = {
  slideId: "a",
  path: "props.title",
  level: "warn",
  code: "W_LENGTH",
  message: "Long title.",
};

describe("DeckProblems", () => {
  it("moves focus to the first problem left once Renumber clears itself", async () => {
    // The editor renumbers, and the eyebrow warnings go.
    const Host = defineComponent({
      setup() {
        const problems = ref([eyebrow, other]);
        return () =>
          h(DeckProblems, {
            open: true,
            problems: problems.value,
            entries: ENTRIES,
            onRenumber: () => (problems.value = [other]),
          });
      },
    });
    wrapper = mount(Host, {
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    await flushPromises();
    const renumber = [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Renumber eyebrows"
    );
    expect(document.activeElement).toBe(renumber);
    renumber.click();
    await flushPromises();
    expect(document.activeElement.classList).toContain("deck-problems__item");
    expect(document.activeElement.textContent).toContain("Long title.");
  });
});

describe("NewDeckDialog", () => {
  const mountNew = () => {
    wrapper = mount(NewDeckDialog, {
      props: { open: false, takenSlugs: ["funding"] },
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    return wrapper;
  };
  const create = () =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Create"
    );

  it("keeps Create enabled and sends an invalid one to the field to fix", async () => {
    const w = mountNew();
    await w.setProps({ open: true });
    await flushPromises();
    create().focus();
    create().click();
    await flushPromises();
    expect(create().disabled).toBe(false);
    expect(document.activeElement.id).toBe("new-deck-title");
    expect(
      document.getElementById("new-deck-title-desc").textContent
    ).toContain("Give the deck a title.");
    expect(w.emitted("create")).toBeUndefined();

    // A title whose link name is taken: on to the link name.
    await w.get("#new-deck-title").setValue("Funding");
    create().click();
    await flushPromises();
    expect(document.activeElement.id).toBe("new-deck-slug");
  });

  it("says why when Enter in the field to fix can't create", async () => {
    const w = mountNew();
    await w.setProps({ open: true });
    await flushPromises();
    const title = w.get("#new-deck-title");
    title.element.focus();
    await title.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(w.get('[aria-live="assertive"]').text()).toBe(
      "Give the deck a title."
    );
  });

  it("states each starter's slide count once", async () => {
    const w = mountNew();
    await w.setProps({ open: true });
    await flushPromises();
    for (const desc of w.findAll(".new-deck__starter-desc"))
      expect(desc.text().match(/\d+ slides?/g)?.length ?? 0).toBeLessThan(2);
    expect(w.text()).not.toContain(" · 9 slides");
  });
});

describe("DeckShareDialog", () => {
  const mountShare = () => {
    wrapper = mount(DeckShareDialog, {
      props: { open: true, deck: SHARE_ROWS.published },
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    return wrapper;
  };
  const copyButton = () =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Copy"
    );

  it("reports copy only when the link is on the clipboard", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) },
    });
    const w = mountShare();
    await flushPromises();
    copyButton().click();
    await flushPromises();
    expect(w.emitted("copy")).toBeUndefined();
    expect(w.emitted("copy-failed")).toHaveLength(1);
    expect(copyButton().textContent.trim()).toBe("Copy");

    navigator.clipboard.writeText = vi.fn(() => Promise.resolve());
    copyButton().click();
    await flushPromises();
    expect(w.emitted("copy")).toHaveLength(1);
    await nextTick();
  });

  it("names /deck by this site's host", async () => {
    const w = mountShare();
    await flushPromises();
    expect(w.text()).toContain(`Show this deck at ${location.host}/deck`);
    expect(w.text()).not.toContain("theopenbrain.org/deck");
  });

  it("has no /deck switch for someone who may not pin", async () => {
    wrapper = mount(DeckShareDialog, {
      props: { open: true, deck: SHARE_ROWS.published, canPin: false },
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    await flushPromises();
    expect(wrapper.find("#deck-share-pin").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Show this deck at");
  });
});

describe("DeckLecturesDialog (OPENBRAIN-65)", () => {
  const mountLectures = (props = {}, sourceOptions = { sessions: [] }) => {
    wrapper = mount(DeckLecturesDialog, {
      props: {
        open: true,
        deck: SHARE_ROWS.published,
        source: lectureSessionsSource(sourceOptions),
        ...props,
      },
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    return wrapper;
  };

  const pressed = (label) =>
    wrapper.findAll("button").find((b) => b.text() === label);

  it("starts a new lecture on the next weekday, never today", async () => {
    const w = mountLectures();
    await flushPromises();
    const day = w.find("#lec-date").element.value;
    expect(day).toBe(nextWeekdayIso());
    expect(day > heldUntilIso()).toBe(true);
    // So the first press makes a lecture still to come: no lock, no question.
    expect(w.find('[data-testid="lec-locks"]').exists()).toBe(false);
    await w.find("#lec-title").setValue("Next week");
    await w.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    expect(pressed("Create lecture and lock deck")).toBeUndefined();
    expect(w.findAll(".lec__session")).toHaveLength(1);
    expect(w.find('[data-testid="lec-locked"]').exists()).toBe(false);
  });

  it("warns that a lecture dated today or earlier locks the deck, and not for a later date", async () => {
    const w = mountLectures();
    await flushPromises();
    expect(w.text()).toContain("From the day of its first lecture");
    await w.find("#lec-date").setValue(todayIso());
    expect(w.find('[data-testid="lec-locks"]').exists()).toBe(true);
    await w.find("#lec-date").setValue("2999-01-01");
    expect(w.find('[data-testid="lec-locks"]').exists()).toBe(false);
    await w.find("#lec-date").setValue("2020-01-01");
    expect(w.find('[data-testid="lec-locks"]').text()).toMatch(
      /locks the deck/
    );
  });

  it("asks before making a lecture that locks the deck, and Cancel makes nothing", async () => {
    const w = mountLectures();
    await flushPromises();
    await w.find("#lec-date").setValue("2020-01-01");
    await w.find("#lec-title").setValue("Held long ago");
    await w.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    // Nothing is made yet: the dialog asks, in the words that matter.
    expect(w.findAll(".lec__session")).toHaveLength(0);
    const question = w
      .findAll('[role="dialog"]')
      .find((d) => d.text().includes("Lock this deck?"));
    expect(question.text()).toContain(
      "1 Jan 2020 is today or earlier. This locks the deck and can't be undone"
    );
    // Focus is on Cancel, so a second Enter can't confirm.
    expect(document.activeElement.textContent.trim()).toBe("Cancel");
    await pressed("Cancel").trigger("click");
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(0);
    expect(pressed("Create lecture and lock deck")).toBeUndefined();

    // Asked again, and this time yes.
    await w.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    await pressed("Create lecture and lock deck").trigger("click");
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(1);
    expect(pressed("Create lecture and lock deck")).toBeUndefined();
    // Made: the deck is locked now, and the dialog says that instead.
    expect(w.find('[data-testid="lec-locks"]').exists()).toBe(false);
    expect(w.find('[data-testid="lec-locked"]').text()).toContain(
      "Taught on 1 Jan 2020"
    );
  });

  it("asks from Enter in the title too", async () => {
    const w = mountLectures();
    await flushPromises();
    await w.find("#lec-date").setValue(todayIso());
    await w.find("#lec-title").setValue("Today");
    await w.find("#lec-title").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(0);
    expect(pressed("Create lecture and lock deck")).toBeTruthy();
  });

  it("asks before a held lecture on a deck that is already locked, in its own words", async () => {
    const w = mountLectures({ lockedOn: "2026-12-03" }, {});
    await flushPromises();
    await w.find("#lec-date").setValue("2020-01-01");
    await w.find("#lec-title").setValue("A repeat, last week");
    await w.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(2);
    const question = w
      .findAll('[role="dialog"]')
      .find((d) => d.text().includes("Create a lecture you can't delete?"));
    expect(question.text()).toContain("It can't be deleted or moved");
    expect(question.text()).not.toContain("locks the deck");
    await pressed("Create lecture").trigger("click");
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(3);
  });

  it("keeps the question's lecture when the form changes behind it, and shows a refusal", async () => {
    const source = lectureSessionsSource({ sessions: [] });
    const create = vi.fn(async () => {
      source.error.value = "The lecture couldn't be created.";
      return null;
    });
    source.create = create;
    wrapper = mount(DeckLecturesDialog, {
      props: { open: true, deck: SHARE_ROWS.published, source },
      attachTo: document.body,
      global: { stubs: { teleport: true } },
    });
    await flushPromises();
    await wrapper.find("#lec-date").setValue("2020-01-01");
    await wrapper.find("#lec-title").setValue("Held long ago");
    await wrapper.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    await pressed("Create lecture and lock deck").trigger("click");
    await flushPromises();
    expect(create).toHaveBeenCalledWith({
      deckId: SHARE_ROWS.published.id,
      title: "Held long ago",
      heldOn: "2020-01-01",
    });
    // The question closes and the dialog says what went wrong.
    expect(pressed("Create lecture and lock deck")).toBeUndefined();
    expect(wrapper.find('.lec [role="alert"]').text()).toBe(
      "The lecture couldn't be created."
    );
  });

  it("says a taught deck is locked and still takes more lectures", async () => {
    const w = mountLectures({ lockedOn: "2026-12-03" }, {});
    await flushPromises();
    expect(w.find('[data-testid="lec-locked"]').text()).toContain(
      "Taught on 3 Dec 2026"
    );
    // Already locked: nothing more to warn about.
    expect(w.find('[data-testid="lec-locks"]').exists()).toBe(false);
    await w.find("#lec-title").setValue("Retina, week 3 (repeat)");
    await w.find('[data-testid="lec-create"]').trigger("click");
    await flushPromises();
    expect(w.findAll(".lec__session")).toHaveLength(3);
  });

  describe("held lectures", () => {
    const session = (id, title, held_on) => ({
      id,
      deck_id: SHARE_ROWS.published.id,
      title,
      held_on,
      share_token: id.padEnd(32, "0"),
      created_at: "2020-01-01T09:00:00Z",
    });
    const HELD = session("a1", "Held last year", "2020-01-01");
    const TODAY = session("a2", "Held today", todayIso());
    const COMING = session("a3", "Still to come", "2999-01-01");
    const deleteButton = (row) =>
      row.findAll("button").find((b) => b.text() === "Delete");

    it("have no Delete and no date field, and a line says why", async () => {
      const w = mountLectures({}, { sessions: [COMING, TODAY, HELD] });
      await flushPromises();
      const [coming, today, held] = w.findAll(".lec__session");
      expect(deleteButton(coming)).toBeTruthy();
      expect(deleteButton(today)).toBeUndefined();
      expect(deleteButton(held)).toBeUndefined();
      expect(coming.attributes("data-held")).toBeUndefined();
      expect(today.attributes("data-held")).toBe("");
      expect(held.attributes("data-held")).toBe("");
      // Copy and Open stay: a held lecture's link still works.
      expect(held.text()).toContain("Copy");
      expect(held.find("a").attributes("href")).toContain(HELD.share_token);
      // The only date field is the new lecture's.
      expect(w.findAll('input[type="date"]')).toHaveLength(1);
      expect(w.find(".lec__session input[type='date']").exists()).toBe(false);
      expect(w.find('[data-testid="lec-held"]').text()).toBe(
        "Held lectures can't be deleted or moved, because students' notes belong to them."
      );
    });

    it("say nothing when every lecture is still to come, and those can be deleted", async () => {
      const w = mountLectures({}, { sessions: [COMING] });
      await flushPromises();
      expect(w.find('[data-testid="lec-held"]').exists()).toBe(false);
      await deleteButton(w.find(".lec__session")).trigger("click");
      await flushPromises();
      const confirm = wrapper
        .findAll("button")
        .find((b) => b.text() === "Delete lecture");
      await confirm.trigger("click");
      await flushPromises();
      expect(w.findAll(".lec__session")).toHaveLength(0);
    });

    it("warn before one is made: it can't be deleted or moved afterwards", async () => {
      // The first one also locks the deck, and says both.
      const fresh = mountLectures();
      await flushPromises();
      await fresh.find("#lec-date").setValue(todayIso());
      expect(fresh.find('[data-testid="lec-locks"]').text()).toMatch(
        /locks the deck.*can't be deleted or moved/s
      );
      expect(fresh.find('[data-testid="lec-permanent"]').exists()).toBe(false);
      fresh.unmount();

      // On a deck already taught there is only the lecture to warn about.
      const w = mountLectures({ lockedOn: "2020-01-01" }, { sessions: [HELD] });
      await flushPromises();
      await w.find("#lec-date").setValue(todayIso());
      expect(w.find('[data-testid="lec-locks"]').exists()).toBe(false);
      expect(w.find('[data-testid="lec-permanent"]').text()).toMatch(
        /can't be\s+deleted or moved/
      );
      await w.find("#lec-date").setValue("2999-01-01");
      expect(w.find('[data-testid="lec-permanent"]').exists()).toBe(false);
    });

    it("show the database's refusal when one is deleted after all", async () => {
      // Listed as still to come by this browser's date, held by Montreal's.
      const source = lectureSessionsSource({ sessions: [COMING] });
      source.remove = async () => {
        source.error.value = lectureErrorMessage({
          status: 400,
          response:
            '{"code":"P0001","message":"lecture_held","details":"Held on 2026-12-03."}',
        });
        return null;
      };
      wrapper = mount(DeckLecturesDialog, {
        props: { open: true, deck: SHARE_ROWS.published, source },
        attachTo: document.body,
        global: { stubs: { teleport: true } },
      });
      await flushPromises();
      await deleteButton(wrapper.find(".lec__session")).trigger("click");
      await flushPromises();
      await wrapper
        .findAll("button")
        .find((b) => b.text() === "Delete lecture")
        .trigger("click");
      await flushPromises();
      expect(wrapper.findAll(".lec__session")).toHaveLength(1);
      expect(wrapper.find('[role="alert"]').text()).toBe(
        "Held lectures can't be deleted or moved, because students' notes belong to them."
      );
    });
  });
});
