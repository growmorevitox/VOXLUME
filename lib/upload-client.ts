"use client";

/**
 * Selected video files stay in the browser. Approval payloads carry only a
 * `fileRef`; once the owner approves, the server creates a YouTube resumable
 * session and the browser PUTs the bytes directly to Google.
 */
const files = new Map<string, File>();

export function registerFile(f: File) {
  const ref = crypto.randomUUID();
  files.set(ref, f);
  return ref;
}
export const getFile = (ref: string) => files.get(ref);

export function uploadToSession(url: string, file: File, onProgress: (pct: number) => void) {
  return new Promise<{ id?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "video/*");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { id?: string });
        } catch {
          resolve({});
        }
      } else reject(new Error(`Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Upload failed — network or CORS error. Check NEXT_PUBLIC_APP_URL matches this site's address."));
    xhr.send(file);
  });
}
