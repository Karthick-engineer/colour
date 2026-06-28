import type { PixelImage } from "./types";

/**
 * Decode a data: URL (or any image URL) into a raw RGBA PixelImage. When `size`
 * is given the image is resized (stretched) to `size`×`size` — the square input
 * exported vision models expect.
 */
export async function decodeImage(src: string, size?: number): Promise<PixelImage> {
  const blob = await (await fetch(src)).blob();
  const bitmap = await createImageBitmap(blob);
  const width = size ?? bitmap.width;
  const height = size ?? bitmap.height;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D context unavailable");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, width, height);
  return { width, height, data };
}

/** Encode a PixelImage back into a PNG data: URL. */
export async function encodePng(image: PixelImage): Promise<string> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");
  const pixels = image.data as Uint8ClampedArray<ArrayBuffer>;
  ctx.putImageData(new ImageData(pixels, image.width, image.height), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return await blobToDataUrl(blob);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
