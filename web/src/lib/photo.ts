export type PreparedPhoto = { blob: Blob; width: number; height: number; url: string };

const MAX_SIDE = 1440;
const MAX_INPUT = 25 * 1024 * 1024;
/** Matches the API's limit, which keeps uploads under Vercel's 4.5 MB request cap. */
const MAX_UPLOAD = 4 * 1024 * 1024;
const QUALITIES = [0.86, 0.75, 0.6, 0.45];

/**
 * Shrinks a chosen photo to at most 1440px on its long side and re-encodes it as
 * JPEG. Drawing through a canvas applies the camera's rotation and drops EXIF
 * (including location) before anything leaves the device; the API re-encodes again.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo (JPEG, PNG or HEIC).');
  if (file.size > MAX_INPUT) throw new Error('That photo is over 25 MB. Choose a smaller one.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('This browser could not read that photo. Try a JPEG or PNG.'); }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) { bitmap.close(); throw new Error('This browser could not prepare that photo.'); }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  // Step the JPEG quality down until the upload fits the 4 MB cap.
  let blob: Blob | null = null;
  for (const quality of QUALITIES) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('This browser could not prepare that photo.');
    if (blob.size <= MAX_UPLOAD) break;
  }
  if (!blob || blob.size > MAX_UPLOAD) throw new Error('That photo is still over 4 MB after resizing. Choose a different one.');
  return { blob, width, height, url: URL.createObjectURL(blob) };
}

/** Instagram-style framing: portraits stop at 4:5, landscapes at 1.91:1. */
export const photoRatio = (width: number, height: number) => Math.min(1.91, Math.max(0.8, width / height));
