import { supabase } from '../supabase';

export interface UploadOptions {
  contentType?: string;
  cacheControl?: string;
  upsert?: boolean;
}

// 上傳檔案至指定 Supabase Storage bucket，並回傳可公開存取的 URL
export async function uploadPublicFile(
  bucket: string,
  path: string,
  file: Blob | File,
  options?: UploadOptions
): Promise<string> {
  const { error } = await supabase.storage.from(bucket).upload(path, file, options);
  if (error) throw error;

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}
