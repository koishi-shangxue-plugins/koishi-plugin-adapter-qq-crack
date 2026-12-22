import { createHash } from 'node:crypto';
import { imageSize } from 'image-size';
import { h } from 'koishi';
import type { QQBot } from '../bot';
import { extractMarkdownText } from '../message/markdown';

const MATERIAL_PATH = '/v2/media-images';
const MATERIAL_MAX_BYTES = 10 * 1024 * 1024;
const MATERIAL_QUOTA_FULL = '40035007';
const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
};

// QQ's default material quota is 100 images per bot.
const MATERIAL_CACHE_LIMIT = 100;
const recyclableMaterials = new WeakMap<QQBot, Map<string, number>>();

function oldestFirst(materials: Map<string, number>)
{
  return [...materials].sort((a, b) => a[1] - b[1]);
}

// Keep quota recovery serialized across concurrent sends by the same bot.
const pendingUploads = new WeakMap<QQBot, Promise<void>>();

async function uploadMaterial(bot: QQBot, bytes: Buffer, contentType: string, filename: string)
{
  const { upload_id, presigned_url } = await bot.http.post<{ upload_id: string; presigned_url: string; }>(
    `${MATERIAL_PATH}/prepare`, {
      file_name: filename,
      file_size: bytes.byteLength,
      content_type: contentType,
      md5: createHash('md5').update(bytes).digest('hex'),
      sha1: createHash('sha1').update(bytes).digest('hex'),
    },
  );
  if (!upload_id || !presigned_url) throw new Error('QQ image upload was not prepared');

  // COS requires the exact declared Content-Type. Use an unauthenticated PUT.
  const put = await fetch(presigned_url, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'Content-Type': contentType },
    signal: AbortSignal.timeout(60_000),
  });
  if (!put.ok) throw new Error(`QQ image upload failed (COS HTTP ${put.status})`);
  const md5 = put.headers.get('etag')?.replace(/"/g, '');
  if (!md5) throw new Error('QQ image upload returned no COS ETag');

  const { image_id, url } = await bot.http.post<{ image_id: string; url: string; }>(`${MATERIAL_PATH}/complete`, { upload_id, md5 });
  if (!/^qqbot-media:\/\/image\/v1\/[^\s()[\]<>]+$/.test(url))
  {
    throw new Error('QQ image upload returned an invalid material reference');
  }
  return { url, imageId: image_id, createdAt: Date.now() };
}

async function deleteOldestMaterial(bot: QQBot)
{
  const materials = recyclableMaterials.get(bot);
  if (!materials) return false;
  for (const [imageId] of oldestFirst(materials))
  {
    try
    {
      await bot.http.delete(MATERIAL_PATH + '/' + encodeURIComponent(imageId) + '/delete');
    } catch (error)
    {
      if (!bot.http.isError(error)) throw error;
      const data = error.response?.data;
      const code = Number(data?.err_code ?? data?.code);
      if (code !== 40035008 && code !== 40035009) throw error;
      materials.delete(imageId);
      continue;
    }
    materials.delete(imageId);
    return true;
  }
  return false;
}

async function uploadMarkdownImage(bot: QQBot, src: string)
{
  const encoded = /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)$/i.exec(src)?.[1];
  if (!encoded || encoded.length > Math.ceil(MATERIAL_MAX_BYTES / 3) * 4)
  {
    throw new Error('QQ Markdown image has an invalid or oversized data URI');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MATERIAL_MAX_BYTES) throw new Error('QQ Markdown image exceeds 10 MiB');
  const image = imageSize(bytes);
  const contentType = IMAGE_TYPES[image.type];
  if (!contentType) throw new Error(`Unsupported QQ Markdown image format: ${image.type}`);
  const rotated = (image.orientation ?? 1) >= 5;
  const width = rotated ? image.height : image.width;
  const height = rotated ? image.width : image.height;

  const upload = (pendingUploads.get(bot) ?? Promise.resolve()).then(async () =>
  {
    await bot.getAccessToken();
    try
    {
      return await uploadMaterial(bot, bytes, contentType, `image.${image.type}`);
    } catch (error)
    {
      if (!bot.http.isError(error)) throw error;
      const data = error.response?.data;
      if (String(data?.code ?? data?.err_code) !== MATERIAL_QUOTA_FULL) throw error;
      if (!await deleteOldestMaterial(bot)) throw error;
      return uploadMaterial(bot, bytes, contentType, `image.${image.type}`);
    }
  });
  pendingUploads.set(bot, upload.then(() => {}, () => {}));
  return { ...await upload, width, height };
}

export type MarkdownUpload = ReturnType<typeof uploadMarkdownImage>;

// Keep uploaded images out of the recycling pool until their encoder finishes sending.
export async function releaseMarkdownUploads(bot: QQBot, uploads: MarkdownUpload[])
{
  const results = await Promise.allSettled(uploads);
  let materials = recyclableMaterials.get(bot);
  if (!materials)
  {
    materials = new Map();
    recyclableMaterials.set(bot, materials);
  }
  for (const result of results)
  {
    if (result.status !== 'fulfilled' || !result.value.imageId) continue;
    const { imageId, createdAt } = result.value;
    materials.set(imageId, createdAt);
  }
  if (materials.size > MATERIAL_CACHE_LIMIT)
  {
    const excess = oldestFirst(materials).slice(0, materials.size - MATERIAL_CACHE_LIMIT);
    for (const [imageId] of excess) materials.delete(imageId);
  }
}

export async function renderMarkdownImages(bot: QQBot, children: h[], uploads: MarkdownUpload[])
{
  const images = new Map<string, MarkdownUpload>();
  const rendered = await h.transformAsync(children, async (element) =>
  {
    if (element.type !== 'img' && element.type !== 'image') return true;
    const src = element.attrs.src || element.attrs.url;
    if (typeof src !== 'string' || !/^data:image\//i.test(src)) return true;
    if (!images.has(src))
    {
      const upload = uploadMarkdownImage(bot, src);
      uploads.push(upload);
      images.set(src, upload);
    }
    const { url, width, height } = await images.get(src);
    const alt = String(element.attrs.alt ?? '').replace(/[#[\]\\\r\n]/g, '').trim() || '图片';
    // QQ renders only the alt text when dimensions are omitted.
    return h.text(`![${alt} #${width}px #${height}px](${url})`);
  });
  return extractMarkdownText(rendered);
}
