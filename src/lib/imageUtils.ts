export interface ProcessedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

export function extractBase64FromDataUrl(dataUrl: string): {
  base64: string;
  mimeType: string;
} {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { base64: '', mimeType: 'image/jpeg' };
  }
  return { mimeType: match[1], base64: match[2] };
}

export async function compressImageFile(file: File): Promise<ProcessedImage> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Load into an HTMLImageElement so we can resize oversized camera photos for fast API & localStorage storage.
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = rawDataUrl;
    });

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const { base64, mimeType } = extractBase64FromDataUrl(rawDataUrl);
      return { dataUrl: rawDataUrl, base64, mimeType };
    }

    ctx.drawImage(img, 0, 0, width, height);
    const compressedUrl = canvas.toDataURL('image/jpeg', 0.78);
    const { base64, mimeType } = extractBase64FromDataUrl(compressedUrl);
    return { dataUrl: compressedUrl, base64, mimeType };
  } catch {
    const { base64, mimeType } = extractBase64FromDataUrl(rawDataUrl);
    return { dataUrl: rawDataUrl, base64, mimeType };
  }
}
