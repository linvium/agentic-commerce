import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

// Our own copy of the decoder, not the library's default CDN. The file is loaded with the first scan.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

/** The first barcode in the picture: parcel labels (Code 128, ITF, QR…) and products (EAN, UPC). */
export async function readBarcode(image: ImageData): Promise<string | null> {
  const [found] = await readBarcodes(image, {
    formats: ['Code128', 'Code39', 'Code93', 'ITF', 'EANUPC', 'QRCode', 'DataMatrix', 'PDF417'],
    maxNumberOfSymbols: 1,
  });
  return found?.text.trim() || null;
}
