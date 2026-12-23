/*
 * RailFigure (OPENBRAIN-194): a picture on a side-scrolling box's track is
 * just the picture. Its images as plates, its label and title under them
 * (OPENBRAIN-83), each
 * pressed to open the book's viewer full screen (where the legend is;
 * OPENBRAIN-82: the picture is the button, the row has no expand icon), and
 * the legends kept in the document for screen readers. No Legend control,
 * thumbnails, play/pause or view-all.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";
import RailFigure from "../RailFigure.vue";

const source = readFileSync(
  resolve(process.cwd(), "src/components/chapter/text/RailFigure.vue"),
  "utf8"
);

const stubs = {
  DemoModal: {
    props: ["show", "title", "ground"],
    template:
      '<div v-if="show" class="stub-dialog" :data-title="title" :data-ground="ground"><slot name="title" /><slot /></div>',
  },
  FigureImages: {
    props: ["images", "index", "view", "caption", "large"],
    template:
      '<div class="stub-viewer" :data-index="index" :data-view="view" :data-large="large">{{ images[index].caption || caption }}</div>',
  },
};

const two = [
  { src: "/img/e1.jpg", alt: "Instruments", caption: "His instruments." },
  { src: "/img/e2.jpg", alt: "", caption: "" },
];

const mountFigure = (props, mode = "track") =>
  mount(RailFigure, {
    props,
    global: { stubs, provide: { exploreRail: ref(mode) } },
    attachTo: document.body,
  });

describe("RailFigure", () => {
  it("is a labelled image that is pressed to open it full screen", async () => {
    const w = mountFigure({
      label: "FIG F",
      title: "Freeman's transorbital lobotomy",
      images: [{ src: "/img/f.jpg", alt: "", caption: "" }],
      caption: "Freeman at work, 1949.",
    });
    expect(w.attributes("aria-label")).toBe(
      "FIG F: Freeman's transorbital lobotomy"
    );
    expect(w.find(".rf-bar .rf-label").text()).toBe("FIG F");
    // OPENBRAIN-82: no expand icon on the row; the picture is the button.
    expect(w.find(".rf-bar button").exists()).toBe(false);
    expect(w.find(".rf-frame button").attributes("aria-label")).toBe(
      "Open Figure F full screen"
    );
    expect(w.findAll("button")).toHaveLength(1);
    // Without an alt of its own the image is described by its legend.
    expect(w.find("img").attributes("alt")).toBe("Freeman at work, 1949.");
    // The legend is not shown, and is still read.
    const legend = w.find("figcaption");
    expect(legend.classes()).toContain("sr-only");
    expect(legend.text()).toBe("Freeman at work, 1949.");
    await w.find("button").trigger("click");
    const dialog = w.find(".stub-dialog");
    expect(dialog.attributes("data-title")).toBe(
      "FIG F: Freeman's transorbital lobotomy"
    );
    expect(dialog.find(".rf-fs-label").text()).toBe("FIG F");
    expect(dialog.find(".stub-viewer").text()).toBe("Freeman at work, 1949.");
    expect(dialog.find(".stub-viewer").attributes("data-large")).toBeDefined();
    w.unmount();
  });

  it("puts a button on each image of a set, and opens the viewer on that image", async () => {
    const w = mountFigure({
      label: "FIG E",
      title: "Burckhardt's cortical excisions",
      images: two,
      caption: "The figure's legend.",
    });
    expect(w.attributes("data-rail-plates")).toBe("2");
    expect(w.findAll(".rf-bar button")).toHaveLength(0);
    const buttons = w.findAll("[data-rail-plate] .rf-frame button");
    expect(buttons.map((b) => b.attributes("aria-label"))).toEqual([
      "Open Figure E, image 1 of 2, full screen",
      "Open Figure E, image 2 of 2, full screen",
    ]);
    // Both legends are read, each once.
    expect(w.find("figcaption.sr-only").text()).toBe(
      "His instruments. The figure's legend."
    );
    await buttons[1].trigger("click");
    const viewer = w.find(".stub-viewer");
    expect(viewer.attributes("data-index")).toBe("1");
    expect(viewer.attributes("data-view")).toBe("single");
    expect(viewer.text()).toBe("The figure's legend.");
    w.unmount();
  });

  it("gives an unnumbered Explore picture a row under the image", () => {
    const w = mountFigure({
      images: [{ src: "/img/bust.jpg", alt: "A bust", caption: "A bust." }],
      name: "Hippocrates’ view on epilepsy",
    });
    expect(w.find(".rf-bar .rf-name").text()).toBe(
      "Hippocrates’ view on epilepsy"
    );
    expect(w.classes()).toContain("rf--bare");
    expect(w.find(".rf-frame button").attributes("aria-label")).toBe(
      "Open Hippocrates’ view on epilepsy full screen"
    );
    // The picture keeps its own description beside the button.
    expect(w.find(".rf-frame img").attributes("alt")).toBe("A bust");
    expect(w.attributes("aria-label")).toBe("Hippocrates’ view on epilepsy");
    w.unmount();
  });

  it("does not open when the press was the end of a drag of the track", async () => {
    const w = mountFigure({
      label: "FIG F",
      images: [{ src: "/img/f.jpg", alt: "", caption: "" }],
    });
    const picture = w.find(".rf-zoom");
    await picture.trigger("pointerdown", { clientX: 300, clientY: 200 });
    await picture.trigger("click", { clientX: 180, clientY: 204, detail: 1 });
    expect(w.find(".stub-dialog").exists()).toBe(false);
    await picture.trigger("pointerdown", { clientX: 300, clientY: 200 });
    await picture.trigger("click", { clientX: 302, clientY: 201, detail: 1 });
    expect(w.find(".stub-dialog").exists()).toBe(true);
    w.unmount();
  });

  it("opens from the keyboard", async () => {
    const w = mountFigure({
      label: "FIG F",
      images: [{ src: "/img/f.jpg", alt: "", caption: "" }],
    });
    // Enter or Space on a button is a click with no pointer (detail 0).
    await w.find(".rf-zoom").trigger("click", { detail: 0 });
    expect(w.find(".stub-dialog").exists()).toBe(true);
    w.unmount();
  });

  it.each(["track", "swipe"])(
    "keeps each numbered plate's name and credit together in %s",
    (mode) => {
      const w = mountFigure(
        {
          images: [
            {
              src: "/d.jpg",
              figureNumber: "D",
              title: "Paris skull",
              caption: "Credit: Paris.",
            },
            {
              src: "/e.jpg",
              figureNumber: "E",
              title: "Lund skull",
              caption: "Credit: Lund.",
            },
          ],
        },
        mode
      );
      const plates = w.findAll("[data-rail-plate]");
      expect(plates.map((p) => p.find(".rf-bar .rf-label").text())).toEqual([
        "FIG D",
        "FIG E",
      ]);
      expect(plates.map((p) => p.find(".rf-bar details p").text())).toEqual([
        "Credit: Paris.",
        "Credit: Lund.",
      ]);
      // Each plate is named by its own number as a button.
      expect(
        plates.map((p) => p.find(".rf-frame button").attributes("aria-label"))
      ).toEqual(["Open Figure D full screen", "Open Figure E full screen"]);
      for (const plate of plates) {
        expect(plate.find(".rf-bar button").exists()).toBe(false);
      }
      w.unmount();
    }
  );

  // Descartes' plates D and E: the figure has no label, each plate has its
  // own. The title must not take the label's column there (on production
  // "FIG D" lay under the title, 9 Dec).
  it("keeps a plate's own number clear of its title", () => {
    const w = mountFigure({
      images: [{ src: "/d.jpg", figureNumber: "D", title: "Paris skull" }],
    });
    expect(w.classes()).toContain("rf--bare");
    expect(
      w.find(".rf-heading").attributes("data-rail-plate-label")
    ).toBeDefined();
    expect(source).toMatch(
      /\.rf--bare \.rf-heading:not\(\[data-rail-plate-label\]\) \.rf-name \{\s*grid-column: 1 \/ 3;/
    );
    expect(source).not.toMatch(/\.rf--bare \.rf-name \{/);
    w.unmount();
  });

  it("sizes a plate by its image once it has loaded", async () => {
    const w = mountFigure({ images: two, label: "FIG E" });
    const plate = w.find("[data-rail-plate]");
    expect(plate.attributes("style")).toBeUndefined();
    const img = plate.find("img").element;
    Object.defineProperty(img, "naturalWidth", { value: 1500 });
    Object.defineProperty(img, "naturalHeight", { value: 1000 });
    await plate.find("img").trigger("load");
    expect(plate.attributes("style")).toContain("--rf-ratio: 1.5");
    w.unmount();
  });

  it("is a page for each image on a phone's swipe track", () => {
    const w = mountFigure({ images: two, label: "FIG E" }, "swipe");
    expect(w.classes()).toContain("rf--swipe");
    expect(w.attributes("style")).toContain("--rf-count: 2");
    w.unmount();
  });

  // OPENBRAIN-210 (Figma 3889:29894): on a phone the box's bar carries the
  // caption, read from the plate; a photograph fills the page and line art
  // sits on white.
  it("tells the box's bar what its plate is called, and says whether it is a photograph or art", async () => {
    const w = mountFigure(
      {
        label: "FIG A",
        title: "The four humors",
        images: [
          { src: "/img/a.jpg", alt: "", caption: "The link." },
          { src: "/img/b.jpg", alt: "", caption: "", focus: "80% 40%" },
        ],
      },
      "swipe"
    );
    const [first, second] = w.findAll("[data-rail-plate]");
    expect(first.attributes()).toMatchObject({
      "data-plate-label": "FIG A",
      "data-plate-name": "The four humors",
      "data-plate-legend": "The link.",
    });
    // Nothing is known of a picture until it has loaded, bar a focal point
    // the author gave it (which makes it a photograph to crop).
    expect(first.attributes("data-plate-tone")).toBeUndefined();
    expect(second.attributes("data-plate-tone")).toBe("photo");
    expect(second.find("img").attributes("style")).toContain(
      "object-position: 80% 40%"
    );
    await first.find("img").trigger("load");
    // A picture the page cannot read is contained, never cropped.
    expect(first.attributes("data-plate-tone")).toBe("art");
    // The label's row is the bar's now.
    expect(w.find(".rf-bar").exists()).toBe(true);
    w.unmount();
  });

  // Maura, 25 Nov (OPENBRAIN-83): "could we always place them at the
  // bottom, like we do on the regular half-and-half screen?"
  it("names the figure under its picture, as the figure pane does", () => {
    for (const mode of ["track", "swipe"]) {
      const w = mountFigure(
        {
          label: "FIG B",
          title: "The rete mirabile",
          images: [{ src: "/img/b.jpg", alt: "", caption: "" }],
        },
        mode
      );
      const bar = w.find("[data-rail-figure-bar]").element;
      const plates = w.find(".rf-frame").element;
      expect(
        plates.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      // The row has no button of its own: the picture is pressed.
      expect(bar.querySelector("button")).toBeNull();
      expect(plates.querySelector("button.rf-zoom")).not.toBeNull();
      w.unmount();
    }
  });

  it("knows its tallest image once all have loaded, so a phone's page can put the name right under it", async () => {
    const w = mountFigure({ images: two, label: "FIG E" }, "swipe");
    const load = async (i, width, height) => {
      const img = w.findAll("[data-rail-plate] img")[i];
      Object.defineProperty(img.element, "naturalWidth", { value: width });
      Object.defineProperty(img.element, "naturalHeight", { value: height });
      await img.trigger("load");
    };
    await load(0, 1500, 1000);
    // One image is still unknown: the row keeps the whole page.
    expect(w.classes()).not.toContain("rf--sized");
    expect(w.attributes("style")).not.toContain("--rf-ratio-min");
    await load(1, 800, 1000);
    expect(w.classes()).toContain("rf--sized");
    expect(w.attributes("style")).toContain("--rf-ratio-min: 0.8");
    w.unmount();
  });

  it("opens on the paper ground in a chapter whose figure pane is paper", async () => {
    const reader = document.createElement("div");
    reader.className = "chapter-reader";
    reader.innerHTML =
      '<div class="figure-pane" data-ground="paper"></div><div id="host"></div>';
    document.body.appendChild(reader);
    const w = mount(RailFigure, {
      props: { images: [two[0]], label: "FIG 2", title: "A figure" },
      global: { stubs, provide: { exploreRail: ref("track") } },
      attachTo: reader.querySelector("#host"),
    });
    await w.find("button").trigger("click");
    expect(w.find(".stub-dialog").attributes("data-ground")).toBe("paper");
    // The paper dialog keeps its plain title.
    expect(w.find(".rf-fs-label").exists()).toBe(false);
    w.unmount();
    reader.remove();
  });
});
