import { versionedLottie } from "../../composables/useLottie.js";
import { publicAsset } from "../../helper/publicAsset.mjs";
// Lazy-loaded from AddFromChapterDialog. No widget player, slide HTML or
// remote media references in the file. Even animated WebP becomes one PNG.
import PptxGenJS from "pptxgenjs";
import { clip, plainText } from "./lecture.js";

function raster(source, width, height) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL(), ratio: width / height };
}

async function bounded(work) {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Still timed out")), 12000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function capture(item, src) {
  if (src) {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = publicAsset(src);
    await bounded(image.decode());
    return raster(image, image.naturalWidth, image.naturalHeight);
  }
  if (item.videoUrl) {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    try {
      await bounded(
        new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = reject;
          video.src = publicAsset(item.videoUrl);
        })
      );
      return raster(video, video.videoWidth, video.videoHeight);
    } finally {
      video.removeAttribute("src");
      video.load();
    }
  }
  // Only render the book's bundled animations, without expressions.
  if (/^\/publicAssets\/animations\/[\w-]+\.json$/.test(item.lottieUrl)) {
    const { default: lottie } =
      await import("lottie-web/build/player/lottie_light_canvas");
    const host = document.createElement("div");
    const animation = versionedLottie(lottie).loadAnimation({
      container: host,
      renderer: "canvas",
      path: item.lottieUrl,
      autoplay: false,
      loop: false,
    });
    try {
      await bounded(
        new Promise((resolve, reject) => {
          animation.addEventListener("DOMLoaded", resolve);
          animation.addEventListener("data_failed", reject);
        })
      );
      const { w, h } = animation.animationData;
      animation.resize(w, h);
      animation.goToAndStop(Math.floor(animation.totalFrames / 2), true);
      return raster(host.querySelector("canvas"), w, h);
    } finally {
      animation.destroy();
    }
  }
  return null;
}

async function still(item, src) {
  try {
    return await capture(item, src);
  } catch {
    return null;
  }
}

// Keep all the words, including long legends and credits, on visible slides.
function pages(value, limit) {
  const parts = [];
  let page = "";
  for (const word of value.split(/\s+/)) {
    if (page && page.length + word.length >= limit) {
      parts.push(page);
      page = "";
    }
    page = page ? page + " " + word : word;
  }
  return [...parts, page];
}

export async function chapterPowerPoint(
  outline,
  picked,
  dividers,
  origin,
  readStill = still
) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "The Open Brain";
  pptx.title = outline.moduleTitle;
  const chapter =
    origin +
    "/chapter/" +
    outline.number +
    "/" +
    encodeURIComponent(outline.moduleSlug);
  const missing = [];
  for (const section of outline.sections) {
    let opened = false;
    let heading = section.title;
    const slideFor = (item) => {
      const slide = pptx.addSlide();
      const divider = !item;
      const ink = divider ? "F3EFE6" : "0A0A0A";
      slide.background = { color: divider ? "0A0A0A" : "F7F5F0" };
      const style = {
        x: 0.72,
        w: 11.9,
        margin: 0,
        color: ink,
        fontFace: "Arial",
        fit: "shrink",
      };
      const url =
        chapter + "#" + encodeURIComponent(item?.paragraphId || section.slug);
      slide.addText(
        clip(
          [outline.moduleTitle, item?.eyebrow || (item && section.title)]
            .filter(Boolean)
            .join("   ·   "),
          85
        ),
        { ...style, y: 0.45, h: 0.36, fontSize: 15, bold: true }
      );
      slide.addText(item ? item.title || heading : section.title, {
        ...style,
        y: divider ? 2 : 0.94,
        h: divider ? 3 : 1,
        fontFace: "Georgia",
        fontSize: divider ? 48 : 30,
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.72,
        y: 6.65,
        w: 0.48,
        h: 0.06,
        fill: { color: "E91E8C" },
        line: { transparency: 100 },
      });
      slide.addText("Open in the chapter", {
        ...style,
        x: 1.4,
        w: 3,
        y: 6.48,
        h: 0.4,
        fontSize: 14,
        hyperlink: { url },
        underline: true,
      });
      return slide;
    };

    for (const item of section.items) {
      if (item.kind === "heading") {
        heading = item.title;
        continue;
      }
      if (!picked.has(item.key)) continue;
      if (!opened && dividers) slideFor();
      opened = true;
      const figure = item.kind === "figure";
      const pictures = item.gallery?.length ? item.gallery : [item.image];
      for (const picture of pictures) {
        const src = typeof picture === "string" ? picture : picture?.src;
        const image = figure && (await readStill(item, src));
        if (figure && !image) missing.push(item.title);
        const body = figure
          ? [
              ...new Set(
                [
                  item.gallery?.length
                    ? item.legend
                    : item.legend || item.caption,
                  picture?.caption,
                  item.credit,
                ]
                  .map(plainText)
                  .filter(Boolean)
              ),
            ].join("  ·  ")
          : item.text;
        for (const part of pages(body, image ? 275 : 440)) {
          const slide = slideFor(item);
          if (image) {
            const w = Math.min(part ? 6.6 : 11.9, 4.1 * image.ratio);
            const h = w / image.ratio;
            slide.addImage({
              data: image.data,
              altText: picture?.alt || item.title,
              x: 0.72 + ((part ? 6.6 : 11.9) - w) / 2,
              y: 4.15 - h / 2,
              w,
              h,
            });
          }
          if (part || !image)
            slide.addText(part || item.placeholder, {
              x: image ? 7.72 : 0.72,
              y: 2.1,
              w: image ? 4.9 : 11.9,
              h: 4.1,
              margin: 0,
              fontFace: "Arial",
              fontSize: image ? 18 : 24,
              color: "3A3A36",
              fit: "shrink",
              valign: "middle",
            });
        }
      }
    }
  }
  return { pptx, missing };
}
