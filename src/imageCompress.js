// Shrinks a big picture in the browser BEFORE it is uploaded, so a 2 MB phone photo or scan travels as a few hundred KB.
// Faster upload on slow mobile data, less storage, and the server's 2 MB limit is never hit.

const MB = 1024 * 1024;
export const fmtSize = (bytes) => (bytes >= MB ? (bytes / MB).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }   // phone photos keep the right way up
  catch {
    try { return await createImageBitmap(file); }
    catch { throw new Error('This picture could not be read. Try JPG or PNG'); }
  }
}

/**
 * Returns a File that is small enough to upload. Small pictures are returned untouched.
 * Bigger ones are scaled down (longest side maxSide) and re-encoded as JPEG (PNG stays PNG when that is already small),
 * lowering quality and size step by step until they are under targetBytes.
 */
export async function compressImage(file, { maxSide = 1600, targetBytes = 400 * 1024, hardBytes = 1.9 * MB } = {}) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a picture (JPG or PNG). A PDF cannot be used');
  const bitmap = await decode(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  const isPng = file.type === 'image/png';
  const sendable = isPng || file.type === 'image/jpeg';
  if (sendable && file.size <= targetBytes && longest <= maxSide) { bitmap.close?.(); return file; }

  let best = null;
  let side = Math.min(maxSide, longest);
  for (let round = 0; round < 4 && !(best && best.size <= targetBytes); round += 1) {
    const scale = side / longest;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);   // JPEG has no transparency
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const tries = [];
    if (isPng) tries.push(['image/png', undefined]);          // logos with a see-through background stay PNG when small enough
    [0.85, 0.75, 0.65, 0.55, 0.45].forEach((q) => tries.push(['image/jpeg', q]));
    for (const [type, quality] of tries) {
      const blob = await toBlob(canvas, type, quality);
      if (blob && (!best || blob.size < best.size)) best = blob;
      if (blob && blob.size <= targetBytes) { best = blob; break; }
    }
    side = Math.round(side * 0.75);
  }
  bitmap.close?.();
  if (!best || best.size > hardBytes) throw new Error('This picture is too large even after shrinking. Use a smaller picture');
  if (sendable && best.size >= file.size && file.size <= hardBytes) return file;   // never make a picture bigger
  const ext = best.type === 'image/png' ? '.png' : '.jpg';
  const base = (file.name || 'picture').replace(/\.[^.]+$/, '');
  return new File([best], base + ext, { type: best.type });
}

/** compressImage plus a small message telling the person what happened. */
export async function prepareImage(file, notify) {
  const out = await compressImage(file);
  if (out !== file) notify?.(`Picture made smaller: ${fmtSize(file.size)} to ${fmtSize(out.size)}`);
  return out;
}
