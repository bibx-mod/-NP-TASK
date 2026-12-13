import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';

const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB limit for fast Nepali mobile playback
const MAX_VIDEO_SECONDS = 65;

export async function validateVideoFile(file: File): Promise<{ durationSec: number }> {
  if (!file.type.startsWith('video/')) {
    throw new Error('Please choose a valid video file (MP4, WebM, or MOV).');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video exceeds 25 MB limit. Please trim or compress the video first.');
  }

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const url = URL.createObjectURL(file);

    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (video.duration && video.duration > MAX_VIDEO_SECONDS) {
        reject(
          new Error(
            `Video is ${Math.round(video.duration)}s long. Keep video ads under ${MAX_VIDEO_SECONDS}s for Nepali mobile networks.`
          )
        );
        return;
      }
      resolve({ durationSec: Math.round(video.duration || 0) });
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to read video metadata. Try MP4 (H.264) format.'));
    };

    video.src = url;
  });
}

export async function uploadVideoToFirebaseStorage(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  await validateVideoFile(file);
  onProgress?.(5);

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const path = `ads/videos/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, path);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'video/mp4',
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = 5 + Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 90);
          onProgress?.(Math.min(95, pct));
        }
      },
      (err: any) => {
        const code = err?.code || '';
        if (code === 'storage/unauthorized') {
          reject(
            new Error(
              'Firebase Storage permission denied. Deploy storage.rules or ensure Firebase Storage is initialized in Firebase Console (nimble-world-r7c1c).'
            )
          );
          return;
        }
        reject(new Error(err?.message || 'Firebase Storage upload failed. Please retry.'));
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve(url);
        } catch (err: any) {
          reject(new Error(err?.message || 'Could not retrieve uploaded video URL.'));
        }
      }
    );
  });
}
