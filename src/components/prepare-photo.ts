// Runs on the phone. Shrinks a photo before it is sent, which also drops its location.

const LONGEST_SIDE = 1600;

const looksHeic = (file: File) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (error) {
    if (!looksHeic(file)) throw error;
    // Large, so it is only downloaded when this browser can't read HEIC itself.
    const { heicTo } = await import("heic-to/csp");
    return heicTo({ blob: file, type: "bitmap" });
  }
}

/** Falls back to the original file. The server cleans every photo again anyway. */
export async function preparePhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await decode(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const small = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return small ?? file;
  } catch {
    return file;
  }
}
