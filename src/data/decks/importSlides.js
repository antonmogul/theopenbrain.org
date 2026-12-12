// Render one page at a time. Only generated images go to chapter-media.
const EDGE = 1920;
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

function checkCount(count, room) {
  if (!count) throw new Error("No slides found.");
  if (count > room)
    throw new Error(`This file needs ${count} slides. Space left: ${room}.`);
}

function scale(width, height) {
  if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
    throw new Error("Invalid page dimensions.");
  return EDGE / Math.max(width, height);
}

async function* pdfPages(file, room, canvas) {
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist"),
    // eslint-disable-next-line import/no-unresolved -- Vite emits this worker as a same-origin asset
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    checkCount(doc.numPages, room);
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: scale(width, height) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({
        canvas,
        viewport,
        annotationMode: pdf.AnnotationMode.DISABLE,
      }).promise;
      const notes = (await page.getAnnotations())
        .filter((a) => a.subtype === "Text")
        .map((a) => a.contentsObj?.str)
        .filter(Boolean)
        .join("\n\n");
      page.cleanup();
      yield notes;
    }
  } finally {
    await task.destroy();
  }
}

async function* pptxPages(file, room, canvas) {
  const { default: Renderer } = await import("pptx-browser");
  const doc = new Renderer();
  try {
    await doc.load(file);
    checkCount(doc.slideCount, room);
    const { cx, cy } = doc.slideSize;
    const width = Math.round(cx * scale(cx, cy));
    for (let i = 0; i < doc.slideCount; i++) {
      await doc.renderSlide(i, canvas, width);
      yield await doc.getSlideNotes(i);
    }
  } finally {
    doc.destroy();
  }
}

export async function* slideImages(file, room) {
  const match = file.name.match(/\.(pdf|pptx)$/i);
  if (!match) {
    checkCount(1, room);
    yield { image: file };
    return;
  }
  if (file.size > MAX_DOCUMENT_BYTES)
    throw new Error("Choose a document of 50 MB or less.");
  const canvas = document.createElement("canvas");
  const pages = match[1].toLowerCase() === "pdf" ? pdfPages : pptxPages;
  let number = 0;
  try {
    for await (const notes of pages(file, room, canvas)) {
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.94)
      );
      if (!blob) throw new Error("Could not render this page.");
      const name = `${file.name.slice(0, -match[0].length).slice(0, 32)} ${++number}.${blob.type.split("/")[1]}`;
      yield { image: new File([blob], name, { type: blob.type }), notes };
    }
  } finally {
    canvas.width = canvas.height = 0;
  }
}
