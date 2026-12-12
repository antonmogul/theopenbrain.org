// @vitest-environment node
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import retina from "@/stories/retinaFullReaderData.json";
import { WIDGET_THUMBS } from "@/widgets/thumbnails";
import { chapterOutline } from "../lecture";
import { chapterPowerPoint } from "../powerpoint";

const outline = chapterOutline(retina, { widgetThumbs: WIDGET_THUMBS });
const widget = outline.sections
  .flatMap((s) => s.items)
  .find((i) => i.widgetId === "upload:retina-photoreceptors");
const origin = "https://theopenbrain.org";
async function archive(pptx) {
  return JSZip.loadAsync(await pptx.write({ outputType: "nodebuffer" }));
}

describe("static chapter downloads", () => {
  it("pairs the three split Retina views with their respective sources", () => {
    const { gallery } = outline.sections
      .flatMap((s) => s.items)
      .find((i) => i.title === "Lateral organization");
    expect(gallery).toHaveLength(3);
    for (const [i, source] of ["Wikipedia", "Webvision", "Wässle"].entries()) {
      expect(gallery[i].caption).toContain(source);
      expect(
        readFileSync("public" + gallery[i].src)
          .subarray(0, 2)
          .toString("hex")
      ).toBe("ffd8");
    }
  });

  it("embeds a real Retina widget still and links to its paragraph without active content", async () => {
    const { pptx, missing } = await chapterPowerPoint(
      outline,
      new Set([widget.key]),
      false,
      origin,
      (_, src) => ({
        data:
          "data:image/jpeg;base64," +
          readFileSync("public" + src.split("?")[0], "base64"),
        ratio: 1.6,
      })
    );
    expect(missing).toEqual([]);
    const zip = await archive(pptx);
    expect(zip.file(/^ppt\/slides\/slide\d+.xml$/)).toHaveLength(1);
    expect(zip.file(/^ppt\/media\/.+\.jpeg?$/)).toHaveLength(1);
    const xml = await zip.file("ppt/slides/slide1.xml").async("string");
    expect(xml).toContain("<p:pic>");
    expect(xml).not.toMatch(/<p:(video|oleObj|timing)|widget-upload|<iframe/);
    const rel = await zip
      .file("ppt/slides/_rels/slide1.xml.rels")
      .async("string");
    expect(rel).toContain(
      origin + "/chapter/2/the-retina#" + widget.paragraphId
    );
    expect(rel.match(/TargetMode="External"/g)).toHaveLength(1);
  });

  it("retains gallery legends, credits and the last words of long selections even without artwork", async () => {
    const figure = {
      ...widget,
      legend: "<b>Legend</b> &amp; credit",
      credit: "Source A",
      gallery: [
        { src: "a", caption: "Plate one" },
        { src: "b", caption: "Plate two" },
      ],
    };
    const text = {
      kind: "text",
      key: "t",
      paragraphId: "p",
      text: "A sentence. ".repeat(60) + "Final words.",
    };
    const section = { ...outline.sections[0], items: [text, figure] };
    const { pptx, missing } = await chapterPowerPoint(
      { ...outline, sections: [section] },
      new Set([widget.key, "t"]),
      true,
      origin,
      () => null
    );
    expect(missing).toEqual([widget.title, widget.title]);
    const zip = await archive(pptx);
    const slides = await Promise.all(
      zip.file(/^ppt\/slides\/slide\d+.xml$/).map((f) => f.async("string"))
    );
    expect(slides[0]).toContain(section.title);
    expect(slides[2]).toContain("Final words.");
    expect(slides[3]).toContain("Plate one");
    expect(slides[4]).toContain("Plate two");
    expect(slides[4]).toContain("Legend &amp; credit");
    expect(slides[4]).toContain("Source A");
  });
});
