"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";

const MAX_SIDE = 1000;

/** Reduz a foto no próprio aparelho antes do envio (fotos de celular têm vários MB; para o cardápio bastam ~1000 px). */
async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Foto do item no cardápio online: escolher (câmera ou galeria), ver a prévia e remover. */
export function PhotoField({ currentUrl }: { currentUrl?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const shown = remove ? null : preview ?? currentUrl ?? null;

  async function onPick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const small = await shrink(file);
    if (small !== file && input.current) {
      const dt = new DataTransfer();
      dt.items.add(small);
      input.current.files = dt.files;
    }
    setRemove(false);
    setPreview(URL.createObjectURL(small));
  }

  return (
    <div>
      <span className="label">Foto do cardápio</span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-line bg-surface text-muted">
          {shown ? <img src={shown} alt="Prévia da foto do item" className="size-full object-cover" /> : <Camera className="size-7" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <input
            ref={input} name="photo" type="file" accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void onPick(e.target.files)}
            className="input file:mr-3 file:rounded-md file:border-0 file:bg-gold-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-800"
          />
          <p className="text-xs text-muted">JPG, PNG ou WEBP. A foto é reduzida automaticamente para carregar rápido no celular do cliente.</p>
          {(currentUrl || preview) && (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox" name="removePhoto" checked={remove}
                onChange={(e) => {
                  setRemove(e.target.checked);
                  if (e.target.checked && input.current) { input.current.value = ""; setPreview(null); }
                }}
                className="size-4 accent-brand-600"
              />
              Remover a foto
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
