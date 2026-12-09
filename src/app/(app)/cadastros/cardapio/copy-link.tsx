"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";

export function CopyLink({ path }: { path: string }) {
  const [url, setUrl] = useState(path);
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl(`${window.location.origin}${path}`), [path]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 select-all truncate rounded-lg border border-line bg-surface px-3 py-2.5 text-sm">{url}</code>
      <button type="button" className="btn btn-outline" onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => undefined)}>
        <Copy className="size-4" /> {copied ? "Copiado" : "Copiar"}
      </button>
      <a href={path} target="_blank" rel="noopener noreferrer" className="btn btn-outline"><ExternalLink className="size-4" /> Abrir</a>
    </div>
  );
}
