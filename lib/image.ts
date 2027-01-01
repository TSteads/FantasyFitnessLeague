// Shrinks a picture in the browser before upload. Redrawing it also strips location data.
export async function shrink(file: File, max: number, square = false): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!image) throw new Error('That picture could not be read. Try a JPEG or PNG.');
  const side = Math.min(image.width, image.height);
  const [sw, sh] = square ? [side, side] : [image.width, image.height];
  const scale = Math.min(1, max / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  canvas.getContext('2d')!.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That picture could not be prepared.');
  return blob;
}
