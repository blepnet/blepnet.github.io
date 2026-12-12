import { compressImageFile } from '../utils/imageCompression';
import { getSupabaseClient } from './supabaseClient';

export type MediaBucket = 'avatars' | 'post-images' | 'stories';

export interface UploadedMediaResult {
  url: string;
  path: string;
}

/**
 * Абстракція сховища медіафайлів.
 * Дозволяє замінити Supabase Storage на S3 / Cloudflare R2 без змін у UI.
 */
export interface MediaStorageProvider {
  uploadImage(
    bucket: MediaBucket,
    userId: string,
    file: File,
    maxDimension?: number
  ): Promise<UploadedMediaResult>;
  deleteImage(bucket: MediaBucket, path: string): Promise<void>;
  extractStoragePath(
    bucket: MediaBucket,
    publicUrl: string | null | undefined
  ): string | null;
}

class SupabaseMediaStorage implements MediaStorageProvider {
  async uploadImage(
    bucket: MediaBucket,
    userId: string,
    file: File,
    maxDimension = 1600
  ): Promise<UploadedMediaResult> {
    const { blob, ext, mimeType } = await compressImageFile(file, {
      maxDimension,
      quality: bucket === 'avatars' ? 0.86 : 0.82,
      preferWebP: true,
    });

    const supabase = getSupabaseClient();
    const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const storagePath = `${userId}/${uniqueName}`;

    const { error } = await supabase.storage
      .from(bucket)
      .upload(storagePath, blob, {
        contentType: mimeType,
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      throw new Error(`Помилка завантаження файлу: ${error.message}`);
    }

    const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    return {
      url: data.publicUrl,
      path: storagePath,
    };
  }

  async deleteImage(bucket: MediaBucket, path: string): Promise<void> {
    const cleanPath = path.replace(/^\/+/, '').trim();
    if (!cleanPath) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage.from(bucket).remove([cleanPath]);
    if (error) {
      throw new Error(`Помилка видалення файлу зі сховища: ${error.message}`);
    }
  }

  extractStoragePath(
    bucket: MediaBucket,
    publicUrl: string | null | undefined
  ): string | null {
    if (!publicUrl) return null;
    const escapedBucket = bucket.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = publicUrl.match(
      new RegExp(
        `/storage/v1/object/(?:public/|sign/|authenticated/)?${escapedBucket}/([^?#]+)`
      )
    );
    const rawPath = match?.[1];
    if (!rawPath) return null;
    try {
      return decodeURIComponent(rawPath).replace(/^\/+/, '');
    } catch {
      return rawPath.replace(/^\/+/, '');
    }
  }
}

export const storageService: MediaStorageProvider = new SupabaseMediaStorage();
