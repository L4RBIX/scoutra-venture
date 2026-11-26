/*
 * Local video handling for the workspace. In demo mode the footage never leaves the browser: it is played from an object
 * URL. The file is kept in memory per job, so the report can play it after the simulated analysis; after a page reload
 * the browser no longer has it and the coach can pick the same file again.
 */
import type { VideoMeta } from "./types";

/** what we accept before trying to decode (the decoder has the final word — see probeVideo) */
export const ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv";
/** configurable through NEXT_PUBLIC_SCOUTRA_MAX_UPLOAD_MB (default 4 GB) */
export const MAX_BYTES = (Number(process.env.NEXT_PUBLIC_SCOUTRA_MAX_UPLOAD_MB) || 4096) * 1024 * 1024;

export class VideoError extends Error {
  constructor(public code: "empty" | "too_large" | "not_video" | "undecodable", message: string) { super(message); }
}

/** checks the file really decodes in this browser and reads its duration and size. Never loads the whole file */
export function probeVideo(file: File): Promise<{ meta: VideoMeta; url: string }> {
  return new Promise((resolve, reject) => {
    if (file.size === 0) return reject(new VideoError("empty", "This file is empty. Choose a video file with footage in it."));
    if (file.size > MAX_BYTES) return reject(new VideoError("too_large", `This file is ${fmtBytes(file.size)}. The limit is ${fmtBytes(MAX_BYTES)}.`));
    if (file.type && !file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name))
      return reject(new VideoError("not_video", `“${file.name}” is not a video. Use MP4, MOV or WebM.`));
    const url = URL.createObjectURL(file), v = document.createElement("video");
    let done = false;
    const finish = (fn: () => void) => { if (done) return; done = true; clearTimeout(timer); v.removeAttribute("src"); v.load(); fn(); };
    const timer = setTimeout(() => finish(() => { URL.revokeObjectURL(url); reject(new VideoError("undecodable", "This video could not be read in the browser. Try exporting it as MP4 (H.264).")); }), 15000);
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => {
      // read everything before finish() detaches the source (after that the element reports NaN / 0)
      const meta: VideoMeta = {
        fileName: file.name, sizeBytes: file.size, mimeType: file.type || null,
        durationSec: Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null,
        width: v.videoWidth || null, height: v.videoHeight || null,
      };
      if (!meta.width && !meta.durationSec) return finish(() => { URL.revokeObjectURL(url); reject(new VideoError("undecodable", `“${file.name}” has no playable video track.`)); });
      finish(() => resolve({ url, meta }));
    };
    v.onerror = () => finish(() => { URL.revokeObjectURL(url); reject(new VideoError("undecodable", `“${file.name}” could not be decoded. It may be damaged or use a codec this browser can't play. MP4 (H.264) works everywhere.`)); });
    v.src = url;
  });
}

const store = new Map<string, { file: File; url: string; meta: VideoMeta }>();
export const videoStore = {
  set(jobId: string, file: File, url: string, meta: VideoMeta) { store.set(jobId, { file, url, meta }); },
  get(jobId: string) { return store.get(jobId) ?? null; },
  release(jobId: string) { const v = store.get(jobId); if (v) { URL.revokeObjectURL(v.url); store.delete(jobId); } },
};

export function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
export function fmtTime(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return "–";
  const s = Math.max(0, Math.round(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}
