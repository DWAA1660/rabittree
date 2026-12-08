type CameraProblem = 'permission' | 'no-camera' | 'unsupported-scanner' | 'unavailable' | 'busy';

export function cameraProblem(error: unknown): CameraProblem {
  const name = (error as { name?: string } | null)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'permission';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'busy';
    default:
      return 'unavailable';
  }
}

export const cameraMessage: Record<CameraProblem, string> = {
  permission: 'Camera access was blocked. Allow Camera in your browser or app settings, then tap Scan QR with Camera again.',
  'no-camera': 'No available camera was found on this device.',
  'unsupported-scanner': 'Live QR scanning is not supported in this browser.',
  unavailable: 'The camera is unavailable here. Use the HTTPS website, check your settings, or choose a QR photo.',
  busy: 'Could not start the camera. Close any other app using it and try again.',
};

const maxImagePixels = 1600;
const maxImageBytes = 20 * 1024 * 1024;

export async function decodeQrPixels(pixels: Uint8ClampedArray, width: number, height: number): Promise<string | null> {
  const { default: decode } = await import('jsqr');
  return decode(pixels, width, height)?.data ?? null;
}

/** Read a selected photo entirely on device; only a decoded cage code is sent for lookup. */
export async function decodeCageQrPhoto(file: File): Promise<string | null> {
  if (file.size > maxImageBytes) throw new Error('Choose a photo under 20 MB.');
  if (file.type && !file.type.startsWith('image/')) throw new Error('Choose an image file containing the QR code.');
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not read this photo. Try a JPG or PNG.'));
      image.src = objectUrl;
    });
    const scale = Math.min(1, maxImagePixels / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Photo scanning is not available here. Type the ear tattoo instead.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return await decodeQrPixels(pixels.data, pixels.width, pixels.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
