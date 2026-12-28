const MAX_SIDE = 2048;
const MAX_BYTES = 2 * 1024 * 1024;

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

export async function prepareFinishImage(file: File): Promise<{ blob: Blob; name: string }> {
  // Canvas encodes one frame of an animated WebP, APNG or GIF.
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  let ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  try {
    while (ratio > 0) {
      canvas.width = Math.max(1, Math.floor(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.floor(bitmap.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) break;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await encode(canvas, 'image/webp', .88);
      if (blob && blob.size <= MAX_BYTES) return { blob, name: file.name.replace(/\.[^.]+$/, '') +
        (blob.type === 'image/webp' ? '.webp' : '.png') };
      if (canvas.width === 1 && canvas.height === 1) break;
      ratio *= .75;
    }
  } finally { bitmap.close(); }
  throw new Error('invalid_image');
}
