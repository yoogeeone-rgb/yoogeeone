/* Prepares uploaded photographs in the browser before they reach GitHub.
   Every photo is redrawn on a canvas, so camera metadata (EXIF, GPS location,
   serial numbers) never leaves the computer, and large originals are resized. */

export const FULL_EDGE = 2560;
export const THUMB_EDGE = 960;
const accepted = new Set(['image/jpeg','image/png','image/webp','image/avif']);

export async function decodeImage(file) {
  const heic = /heic|heif/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  if (!heic && !accepted.has(file.type)) throw Error('JPG, PNG, WebP, AVIF, HEIC 사진을 선택해 주세요.');
  if (file.size > 80 * 1024 * 1024) throw Error('사진 파일이 너무 큽니다. 80 MB 이하로 저장해 주세요.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw Error('이미지 크기를 읽지 못했습니다.');
    return image;
  } catch (error) {
    throw Error(error.message && !/decode/i.test(error.message) ? error.message
      : heic ? '이 브라우저는 HEIC를 읽지 못합니다. Safari를 쓰거나 JPG로 저장해 올려 주세요.' : '사진을 읽지 못했습니다. JPG로 저장해 올려 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(source, edge) {
  const width = source.naturalWidth ?? source.width, height = source.naturalHeight ?? source.height;
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', {alpha:false});
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function stampWatermark(canvas, {text, position, opacity}) {
  if (!text.trim()) return;
  const context = canvas.getContext('2d');
  const size = Math.max(12, Math.round(Math.max(canvas.width, canvas.height) * 0.022));
  const margin = Math.round(size * 1.3);
  context.save();
  context.font = `600 ${size}px "Hanken Grotesk", system-ui, sans-serif`;
  context.textBaseline = 'alphabetic';
  context.globalAlpha = opacity / 100;
  context.shadowColor = 'rgba(0,0,0,.35)';
  context.shadowBlur = Math.round(size / 4);
  context.fillStyle = '#fff';
  const width = context.measureText(text).width;
  const x = position === 'bl' ? margin : position === 'center' ? (canvas.width - width) / 2 : canvas.width - width - margin;
  const y = position === 'center' ? (canvas.height + size) / 2 : canvas.height - margin;
  context.fillText(text, x, y);
  context.restore();
}

/* Safari cannot encode WebP and silently returns PNG, so fall back to JPEG. */
async function encode(canvas, quality) {
  const blob = type => new Promise(resolve => canvas.toBlob(resolve, type, quality));
  const webp = await blob('image/webp');
  if (webp?.type === 'image/webp') return webp;
  const jpeg = await blob('image/jpeg');
  if (!jpeg) throw Error('사진을 변환하지 못했습니다.');
  return jpeg;
}

/* Returns the published full-size file and, for large photos, a lighter grid thumbnail. */
export async function preparePhoto(file, watermark) {
  const image = await decodeImage(file);
  const full = draw(image, FULL_EDGE);
  if (watermark?.enabled) stampWatermark(full, watermark);
  const fullFile = await encode(full, 0.86);
  const result = {full:fullFile, width:full.width, height:full.height};
  if (Math.max(full.width, full.height) > THUMB_EDGE * 1.25) {
    const thumb = draw(full, THUMB_EDGE);
    result.thumb = await encode(thumb, 0.8);
    result.thumbWidth = thumb.width;
  }
  return result;
}

/* Smaller copy for private client galleries: no watermark, longest edge given. */
export async function galleryImages(file) {
  const image = await decodeImage(file);
  const full = draw(image, FULL_EDGE);
  const thumb = draw(full, 720);
  return {
    full:await encode(full, 0.88), width:full.width, height:full.height,
    thumb:await encode(thumb, 0.78),
  };
}

/* Wardrobe guide photo: longest edge 1200px, no watermark, metadata removed. */
export async function prepareLook(file) {
  const image = await decodeImage(file);
  return encode(draw(image, 1200), 0.82);
}
