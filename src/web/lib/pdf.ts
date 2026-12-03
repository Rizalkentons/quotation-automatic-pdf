import * as pdfjs from "pdfjs-dist";
import { extractTextPages } from "../../core/pdf-text";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";

export async function readTextPages(bytes: Uint8Array) {
  // pdfjs takes over the buffer it is given, so it gets a copy.
  const task = pdfjs.getDocument({ data: bytes.slice() });
  try {
    return await extractTextPages(await task.promise);
  } finally {
    await task.destroy();
  }
}
