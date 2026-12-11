/**
 * A photo is made small on the phone before it is sent (CH-11.R1.1): its longer side at most 1600 px,
 * as JPEG, so a 12-megapixel photo of a report travels as a few hundred kilobytes. PDFs go as they are.
 */
export const MAX_PHOTO_PX = 1600;
export const JPEG_QUALITY = 0.85;

/** The size a photo is drawn at: its longer side at most `max`, never enlarged. */
export function fitWithin(w: number, h: number, max = MAX_PHOTO_PX): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** A photo (any type the browser can open) as a JPEG of at most 1600 px, turned as the camera held it. */
export async function downscalePhoto(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { w, h } = fitWithin(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("No canvas.");
    // A transparent PNG becomes JPEG on white paper, not black.
    g.fillStyle = "white";
    g.fillRect(0, 0, w, h);
    g.drawImage(bmp, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No JPEG."))), "image/jpeg", JPEG_QUALITY),
    );
  } finally {
    bmp.close();
  }
}

/** Bytes as base64, in slices: one `String.fromCharCode(...)` over a whole file overflows the stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** A PDF by its type or its name (some phones send PDFs without a type). */
export function isPdf(file: { type: string; name: string }): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}
