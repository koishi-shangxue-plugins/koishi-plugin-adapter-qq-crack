import { GroupInternal } from './internal';

export interface ImageMaterial
{
  image_id: string;
  url: string;
  file_name: string;
  preview_url?: string;
  created_at: string | number;
  expires_at: string | number;
}

declare module './internal' {
  interface GroupInternal
  {
    prepareMediaImage(data: {
      file_name: string; file_size: number; content_type: string; md5: string; sha1: string;
    }): Promise<{ upload_id: string; presigned_url: string; expires_in: number; }>;
    completeMediaImage(data: { upload_id: string; md5: string; }): Promise<{
      image_id: string; url: string; ttl: number; preview_url?: string;
    }>;
    getMediaImages(params?: { cursor?: string; }): Promise<{
      images: ImageMaterial[]; next_cursor?: string; total: string | number;
    }>;
    deleteMediaImage(imageId: string): Promise<void>;
  }
}

GroupInternal.define(false, {
  '/v2/media-images/prepare': { POST: 'prepareMediaImage' },
  '/v2/media-images/complete': { POST: 'completeMediaImage' },
  '/v2/media-images': { GET: 'getMediaImages' },
  '/v2/media-images/{image.id}/delete': { DELETE: 'deleteMediaImage' },
});
