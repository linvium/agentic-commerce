import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useT } from '../i18n';
import { scanMessages as m } from './messages';

const LOOK_EVERY_MS = 150;
/** The same code counts again only after it was out of the picture this long. */
const SAME_CODE_AFTER_MS = 1_500;
/** Wide enough for the thin bars of a parcel label, small enough to decode between two looks. */
const MAX_WIDTH = 1_280;

/** The picture of the back camera; calls `onRead` for every barcode that comes into it. */
export function CameraReader({ onRead }: { onRead: (code: string) => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const read = useEffectEvent((code: string) => {
    if ('vibrate' in navigator) navigator.vibrate(60);
    onRead(code);
  });

  // The camera is a device outside React: it runs while the picture is on the screen.
  useEffect(() => {
    const screen = video.current;
    if (!screen) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = { code: '', at: 0 };
    const canvas = document.createElement('canvas');
    const paint = canvas.getContext('2d', { willReadFrequently: true });

    const run = async () => {
      const [camera, { readBarcode }] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'environment', width: { ideal: 1_920 }, height: { ideal: 1_080 } },
        }),
        import('./barcode-reader'),
      ]);
      stream = camera;
      if (stopped) {
        release(camera);
        return;
      }
      screen.srcObject = camera;
      await screen.play();
      const look = async () => {
        const { videoWidth, videoHeight } = screen;
        if (paint && videoWidth > 0) {
          const scale = Math.min(1, MAX_WIDTH / videoWidth);
          canvas.width = Math.round(videoWidth * scale);
          canvas.height = Math.round(videoHeight * scale);
          paint.drawImage(screen, 0, 0, canvas.width, canvas.height);
          const code = await readBarcode(paint.getImageData(0, 0, canvas.width, canvas.height));
          const now = Date.now();
          if (code !== null && !stopped) {
            const isNew = code !== last.code || now - last.at > SAME_CODE_AFTER_MS;
            last = { code, at: now };
            if (isNew) read(code);
          }
        }
        if (!stopped) timer = setTimeout(() => void look().catch(fail), LOOK_EVERY_MS);
      };
      await look();
    };
    const fail = (error: unknown) => {
      if (stopped) return;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      setProblem(denied ? 'denied' : 'failed');
    };
    void run().catch(fail);
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) release(stream);
      screen.srcObject = null;
    };
  }, []);

  if (problem !== null) {
    return (
      <p role="alert" className="text-bad-fg">
        {t(problem === 'denied' ? m.denied : m.failed)}
      </p>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-md bg-black">
      <video
        ref={video}
        muted
        playsInline
        aria-hidden="true"
        className="aspect-[4/3] w-full object-cover"
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-md border-2 border-white/80"
      />
    </div>
  );
}

function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}
