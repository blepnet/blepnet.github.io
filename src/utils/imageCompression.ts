export interface CompressOptions {
  maxDimension?: number;
  quality?: number;
  preferWebP?: boolean;
}

function supportsWebP(): boolean {
  try {
    const canvas = document.createElement('canvas');
    if (!canvas.getContext) return false;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

export async function compressImageFile(
  file: File,
  options: CompressOptions = {}
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  const { maxDimension = 1600, quality = 0.84, preferWebP = true } = options;

  // Allow animated GIF avatars without destroying animation if under 3 MB
  if (file.type === 'image/gif' && file.size <= 3 * 1024 * 1024) {
    return { blob: file, ext: 'gif', mimeType: 'image/gif' };
  }

  const imageBitmap = await loadImageElement(file);
  const { naturalWidth: width, naturalHeight: height } = imageBitmap;

  let targetWidth = width;
  let targetHeight = height;

  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      targetWidth = maxDimension;
      targetHeight = Math.round((height / width) * maxDimension);
    } else {
      targetHeight = maxDimension;
      targetWidth = Math.round((width / height) * maxDimension);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetWidth);
  canvas.height = Math.max(1, targetHeight);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { blob: file, ext: 'jpg', mimeType: file.type || 'image/jpeg' };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageBitmap, 0, 0, canvas.width, canvas.height);

  const useWebP = preferWebP && supportsWebP();
  const mimeType = useWebP ? 'image/webp' : 'image/jpeg';
  const ext = useWebP ? 'webp' : 'jpg';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Не вдалося стиснути зображення'));
      },
      mimeType,
      quality
    );
  });

  return { blob, ext, mimeType };
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Некоректний файл зображення'));
    };
    img.src = url;
  });
}

export async function fileToCompressedDataUrl(
  file: File,
  options?: CompressOptions
): Promise<string> {
  const { blob } = await compressImageFile(file, options);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Помилка читання файлу'));
    };
    reader.onerror = () => reject(new Error('Помилка читання файлу'));
    reader.readAsDataURL(blob);
  });
}
