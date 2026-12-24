export type CameraFailureReason = 'denied' | 'not-found' | 'error';

/** Rear camera only, no microphone, no recording. */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: { facingMode: 'environment' },
  audio: false,
};

function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    return typeof name === 'string' ? name : '';
  }
  return '';
}

/** Map getUserMedia failures to the distinct localized camera errors. */
export function classifyCameraError(error: unknown): CameraFailureReason {
  const name = errorName(error);
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'not-found';
  return 'error';
}

export async function requestCameraStream(mediaDevices: MediaDevices): Promise<MediaStream> {
  return mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
}

/** Stop every track, continuing even if one track throws while stopping. */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // A track that is already stopped (or fails to stop) must not leak the others.
    }
  }
}
