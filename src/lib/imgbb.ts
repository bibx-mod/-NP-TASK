export interface ImgBBUploadResult {
  url: string;
  thumbUrl: string;
  deleteUrl: string;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_RAW_BYTES = 12 * 1024 * 1024; // 12 MB pre-compression limit

export async function compressImageClientSide(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<{ blob: Blob; base64: string }> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Only JPG, PNG, or WEBP screenshots are supported.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Image is too large (maximum 12 MB before compression).');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas compression is unavailable on this browser.'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to compress image.'));
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            resolve({ blob, base64 });
          };
          reader.onerror = () => reject(new Error('Failed to read compressed image.'));
          reader.readAsDataURL(blob);
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode selected image file.'));
    };

    img.src = objectUrl;
  });
}

export async function uploadScreenshotToImgBB(
  file: File,
  options: {
    apiKey: string;
    endpoint: string;
    onProgress?: (percent: number) => void;
  }
): Promise<ImgBBUploadResult> {
  const { apiKey, endpoint, onProgress } = options;
  if (!apiKey?.trim()) {
    throw new Error('ImgBB API key is not configured. Please contact admin.');
  }

  onProgress?.(10);
  const { base64 } = await compressImageClientSide(file);
  onProgress?.(35);

  const formData = new FormData();
  formData.append('key', apiKey.trim());
  formData.append('image', base64);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint || 'https://api.imgbb.com/1/upload', true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = 35 + Math.round((event.loaded / event.total) * 60);
        onProgress(Math.min(95, pct));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && parsed?.success && parsed?.data?.url) {
          onProgress?.(100);
          resolve({
            url: parsed.data.url,
            thumbUrl: parsed.data.thumb?.url || parsed.data.url,
            deleteUrl: parsed.data.delete_url || '',
          });
        } else {
          reject(new Error(parsed?.error?.message || `ImgBB upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Invalid response from ImgBB upload server.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading screenshot. Please retry.'));
    };

    xhr.send(formData);
  });
}
