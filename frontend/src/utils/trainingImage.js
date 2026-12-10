import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const canvasBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

async function optimizeRasterImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP, or PDF file.');
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / bitmap.width, 1200 / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await canvasBlob(canvas, 'image/webp', 0.86);
  if (!blob) throw new Error('This image could not be prepared for upload.');
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'training-image';
  return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
}

export async function prepareTrainingImage(file) {
  if (!file) return null;
  if (file.size > 10 * 1024 * 1024) throw new Error('Training image must be 10 MB or smaller.');
  if (file.type !== 'application/pdf') return optimizeRasterImage(file);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfDocument = await pdfjsLib.getDocument({ data: bytes }).promise;
  const page = await pdfDocument.getPage(1);
  const naturalViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 1800 / naturalViewport.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  const blob = await canvasBlob(canvas, 'image/jpeg', 0.88);
  await pdfDocument.destroy();
  if (!blob) throw new Error('The first page of this PDF could not be converted.');
  const baseName = file.name.replace(/\.pdf$/i, '') || 'training-image';
  return new File([blob], `${baseName}-page-1.jpg`, { type: 'image/jpeg' });
}
