// Webcam helper. The camera only starts on request, frames are measured in this page for image quality
// (brightness, contrast, sharpness) and never stored or sent. Tracks stop after use, on navigation and on pagehide.
import { cameraFrameQuality } from './rules.js';

let stream = null;
let generation = 0;

export const cameraSupported = () => !!(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

/** Starts the camera into a <video>. Throws if unsupported, denied, or stopped while waiting for permission. */
export async function startCamera(video) {
  stopCamera();
  if (!cameraSupported()) throw new Error('This browser has no camera support.');
  const mine = ++generation;
  const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  if (mine !== generation) { s.getTracks().forEach(t => t.stop()); throw new Error('Camera request was cancelled.'); }
  stream = s;
  video.muted = true;
  video.setAttribute('playsinline', '');
  video.srcObject = s;
  await video.play();
  return s;
}

export function stopCamera() {
  generation++;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
}

/** Quality of the current video frame, or null if no frame is available. */
export function measureVideo(video) {
  if (!video || !video.videoWidth) return null;
  const w = 160, h = 120;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(video, 0, 0, w, h);
  return cameraFrameQuality(g.getImageData(0, 0, w, h).data, w, h);
}

/** Readable reason for a getUserMedia failure. */
export function cameraError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera permission was not granted.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found.';
  if (n === 'NotReadableError') return 'The camera is in use by another application.';
  return (e && e.message) || 'The camera could not be started.';
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', stopCamera);
  window.addEventListener('hashchange', stopCamera);
}
