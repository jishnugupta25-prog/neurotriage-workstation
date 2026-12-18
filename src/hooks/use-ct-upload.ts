import { useCallback, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MAX_SCAN_BYTES, checkDicom, checkPixels, checkVerdict, scanFileKind, type CtCheck } from "@/lib/ct-check";
import { verifyCtImage } from "@/lib/ct-verify.functions";

export type CtUploadState =
  | { status: "empty" }
  | { status: "checking"; name: string }
  | { status: "accepted"; name: string }
  | { status: "rejected"; name: string; reason: string };

function draw(bitmap: ImageBitmap, max: number) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/** Holds the scan chosen by the patient; `file` is set only after it passed the CT check. */
export function useCtUpload() {
  const verify = useServerFn(verifyCtImage);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<CtUploadState>({ status: "empty" });
  const run = useRef(0);

  const check = useCallback(async (f: File): Promise<CtCheck> => {
    const kind = scanFileKind(f.name);
    if (kind === "unsupported") return { ok: false, reason: "Only CT scans as .dcm, .png or .jpg files are accepted." };
    if (f.size > MAX_SCAN_BYTES) return { ok: false, reason: "This file is too large. The limit is 25 MB." };
    if (kind === "dicom") return checkDicom(new Uint8Array(await f.slice(0, 64 * 1024 + 16).arrayBuffer()));
    let bitmap: ImageBitmap;
    try { bitmap = await createImageBitmap(f); } catch { return { ok: false, reason: "This image could not be read." }; }
    try {
      const small = draw(bitmap, 128);
      const pixels = checkPixels(small.ctx.getImageData(0, 0, small.canvas.width, small.canvas.height).data, small.canvas.width, small.canvas.height);
      if (!pixels.ok) return pixels;
      const imageDataUrl = draw(bitmap, 512).canvas.toDataURL("image/jpeg", 0.85);
      try { return checkVerdict(await verify({ data: { imageDataUrl } })); } catch { return checkVerdict(null); }
    } finally { bitmap.close(); }
  }, [verify]);

  const choose = useCallback(async (f: File) => {
    const id = ++run.current;
    setFile(null);
    setState({ status: "checking", name: f.name });
    let result: CtCheck;
    try { result = await check(f); } catch { result = { ok: false, reason: "This file could not be read." }; }
    if (id !== run.current) return;
    if (result.ok) { setFile(f); setState({ status: "accepted", name: f.name }); }
    else setState({ status: "rejected", name: f.name, reason: result.reason });
  }, [check]);

  const clear = useCallback(() => { run.current++; setFile(null); setState({ status: "empty" }); }, []);

  return { file, state, choose, clear };
}
