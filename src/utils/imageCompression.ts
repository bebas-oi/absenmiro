/**
 * Compresses uploaded stamp / signature images cleanly for Cloud Firestore storage
 * while preserving transparent backgrounds (PNG / WebP alpha) when possible.
 */

export async function compressStampOrSignatureFile(
  file: File,
  options?: { maxDim?: number; maxChars?: number }
): Promise<string> {
  const maxDim = options?.maxDim ?? 300;
  const maxChars = options?.maxChars ?? 155000;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  return compressDataUrlForCloud(rawDataUrl, { maxDim, maxChars });
}

export async function compressDataUrlForCloud(
  dataUrl: string,
  options?: { maxDim?: number; maxChars?: number }
): Promise<string> {
  const maxDim = options?.maxDim ?? 300;
  const maxChars = options?.maxChars ?? 155000;

  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let width = img.naturalWidth || maxDim;
      let height = img.naturalHeight || maxDim;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }

      const renderPngOrWebp = (w: number, h: number): string | null => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        // 1. Try lossless PNG first if already small
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= maxChars) return pngUrl;

        // 2. Try transparent WebP (much smaller while keeping alpha channel)
        for (const q of [0.88, 0.76, 0.64, 0.5]) {
          const webpUrl = canvas.toDataURL('image/webp', q);
          if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxChars) {
            return webpUrl;
          }
        }

        return null;
      };

      // Try progressive scales while preserving transparency
      let w = width;
      let h = height;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const transparentCandidate = renderPngOrWebp(w, h);
        if (transparentCandidate) {
          resolve(transparentCandidate);
          return;
        }
        w = Math.max(60, Math.round(w * 0.78));
        h = Math.max(60, Math.round(h * 0.78));
      }

      // Final JPEG fallback (white background) if image is ultra-detailed
      const jpgCanvas = document.createElement('canvas');
      jpgCanvas.width = Math.min(width, 240);
      jpgCanvas.height = Math.min(height, 240);
      const jCtx = jpgCanvas.getContext('2d');
      if (!jCtx) {
        reject(new Error('Gagal memproses gambar di browser.'));
        return;
      }
      jCtx.fillStyle = '#ffffff';
      jCtx.fillRect(0, 0, jpgCanvas.width, jpgCanvas.height);
      jCtx.drawImage(img, 0, 0, jpgCanvas.width, jpgCanvas.height);
      for (const q of [0.8, 0.65, 0.5]) {
        const jpgUrl = jpgCanvas.toDataURL('image/jpeg', q);
        if (jpgUrl.length <= maxChars) {
          resolve(jpgUrl);
          return;
        }
      }

      reject(new Error('Ukuran gambar terlalu besar setelah dikompres. Gunakan file gambar yang lebih sederhana.'));
    };
    img.onerror = () => reject(new Error('Gagal memuat gambar yang dipilih.'));
    img.src = dataUrl;
  });
}
