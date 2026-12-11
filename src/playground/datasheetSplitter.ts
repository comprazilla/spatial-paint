/**
 * Automatic 3-Panel Orthographic Datasheet Splitter (Caminho A — Wrap3D)
 *
 * Given a wide 16:9 studio datasheet with 3 full-body figures arranged left-to-right:
 *  - Panel 1 (Left):   Bald Mannequin Front View (unobstructed X/Y silhouette)
 *  - Panel 2 (Center): Bald Mannequin 90° Side Profile (unobstructed Z depth & spine curve)
 *  - Panel 3 (Right):  Finished Character with Hair & Outfit (palette & garment reference)
 *
 * Splits the sheet automatically in browser canvas into 3 clean aligned image URLs
 * so `captureMultiPoseReference` measures true Front + Side 3D profiles from the bald mannequin!
 */

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export interface SplitDatasheetResult {
  isThreePanelDatasheet: boolean;
  frontMannequinUrl: string;
  sideMannequinUrl?: string;
  dressedFrontUrl?: string;
}

/**
 * Checks if `imageUrl` is a wide 3-panel turnaround datasheet (aspect > 1.38) and extracts
 * Left (Bald Front), Center (Bald Side 90°), and Right (Finished Dressed Front) panels cleanly.
 */
export async function splitOrthographicDatasheetIfWide(
  imageUrl: string
): Promise<SplitDatasheetResult> {
  if (typeof document === 'undefined') {
    return { isThreePanelDatasheet: false, frontMannequinUrl: imageUrl };
  }

  const img = await loadHtmlImage(imageUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  // Single-portrait image: pass through untouched
  if (w < 600 || w / Math.max(1, h) < 1.38) {
    return { isThreePanelDatasheet: false, frontMannequinUrl: imageUrl };
  }

  // Scan horizontal foreground density on a downscaled strip to find clean valleys between the 3 figures
  const scanW = 320;
  const scanH = Math.max(64, Math.round((h / w) * scanW));
  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = scanW;
  scanCanvas.height = scanH;
  const sCtx = scanCanvas.getContext('2d')!;
  sCtx.drawImage(img, 0, 0, scanW, scanH);
  const pixels = sCtx.getImageData(0, 0, scanW, scanH).data;

  // Sample background color from top-left corner
  const bgR = pixels[0];
  const bgG = pixels[1];
  const bgB = pixels[2];

  const colCount = new Float32Array(scanW);
  for (let x = 0; x < scanW; x++) {
    let fg = 0;
    for (let y = 4; y < scanH - 4; y++) {
      const i4 = (y * scanW + x) * 4;
      const dist = Math.hypot(pixels[i4] - bgR, pixels[i4 + 1] - bgG, pixels[i4 + 2] - bgB);
      if (dist > 22) fg++;
    }
    colCount[x] = fg;
  }

  // Find lowest-density split columns around 33% and 66%
  const findValley = (loFrac: number, hiFrac: number): number => {
    const lo = Math.max(4, Math.floor(scanW * loFrac));
    const hi = Math.min(scanW - 5, Math.ceil(scanW * hiFrac));
    let bestX = Math.floor((lo + hi) * 0.5);
    let bestVal = Infinity;
    for (let x = lo; x <= hi; x++) {
      const avg = (colCount[x - 1] + colCount[x] + colCount[x + 1]) / 3;
      if (avg < bestVal) {
        bestVal = avg;
        bestX = x;
      }
    }
    return bestX / scanW;
  };

  const split1 = findValley(0.28, 0.42);
  const split2 = findValley(0.56, 0.72);

  // Verify all 3 regions actually contain a figure
  const sumRange = (aFrac: number, bFrac: number): number => {
    const a = Math.floor(aFrac * scanW);
    const b = Math.floor(bFrac * scanW);
    let s = 0;
    for (let x = a; x < b; x++) s += colCount[x];
    return s;
  };
  if (sumRange(0.02, split1) < 40 || sumRange(split1, split2) < 30 || sumRange(split2, 0.98) < 40) {
    return { isThreePanelDatasheet: false, frontMannequinUrl: imageUrl };
  }

  const cropToDataUrl = (x0Frac: number, x1Frac: number): string => {
    const sx = Math.max(0, Math.floor(x0Frac * w));
    const sw = Math.max(16, Math.min(w - sx, Math.ceil((x1Frac - x0Frac) * w)));
    const pad = Math.round(sw * 0.06);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw + pad * 2;
    outCanvas.height = h;
    const oCtx = outCanvas.getContext('2d')!;
    oCtx.fillStyle = `rgb(${bgR},${bgG},${bgB})`;
    oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    oCtx.drawImage(img, sx, 0, sw, h, pad, 0, sw, h);
    return outCanvas.toDataURL('image/png');
  };

  return {
    isThreePanelDatasheet: true,
    frontMannequinUrl: cropToDataUrl(0, split1),
    sideMannequinUrl: cropToDataUrl(split1, split2),
    dressedFrontUrl: cropToDataUrl(split2, 1),
  };
}
