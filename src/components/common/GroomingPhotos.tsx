import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { http } from "@/lib/http";
import { buildImageUrl } from "@/lib/api";
import { AREA_LABELS } from "@/lib/salonReport";

type Photo = { area: string; url: string; description?: string };
type Props = {
  pet: string;
  photos: Photo[];
  compact?: boolean;
  onRefresh: () => void;
};

// The server issues a new short-lived link on every read. Only these
// immutable photo resources can retain their current image across reads.
function identity(url: string) {
  const path = url.split("?")[0];
  return /\/api\/store-visits\/photos\/[1-9]\d*\/content$/.test(path) ? path : url;
}

type PhotoButtonProps = {
  url: string;
  alt: string;
  label: string;
  className: string;
  imageClass: string;
  refresh: () => void;
  onOpen: () => void;
  children?: React.ReactNode;
};

function PhotoButton(props: PhotoButtonProps) {
  // Never pass an arbitrary or absolute URL from a report to the authenticated client.
  if (/^\/api\/partners\/photos\/[1-9]\d*\/content$/.test(props.url)) {
    return <SalonPhoto key={props.url} {...props} />;
  }
  return <SignedPhoto {...props} />;
}

function SalonPhoto({ url, alt, label, className, imageClass, onOpen, children }: PhotoButtonProps) {
  const tx = useSiteText();
  const placeholder = useRef<HTMLSpanElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl: string | undefined;
    let observer: IntersectionObserver | undefined;
    const load = async () => {
      observer?.disconnect();
      if (signal.aborted) return;
      try {
        const { data } = await http.get<Blob>(url, { signal, cache: "no-store", redirect: "error" });
        if (signal.aborted) return;
        if (!(data instanceof Blob) || !data.size) throw new Error("Empty photo");
        objectUrl = URL.createObjectURL(data);
        setSrc(objectUrl);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    };
    if (typeof IntersectionObserver === "undefined" || !placeholder.current) {
      void load();
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) void load();
      }, { rootMargin: "160px" });
      observer.observe(placeholder.current);
    }
    return () => {
      controller.abort();
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, attempt]);

  if (failed) return (
    <button type="button" className={`${className} bg-[#F2F7F0] text-xs font-semibold text-[#315B42]`}
      aria-label={tx("Retry {0}", label.replace(/^Open /, ""))} onClick={() => {
        setSrc(null);
        setFailed(false);
        setAttempt(value => value + 1);
      }}>
      {tx("Retry photo")}
    </button>
  );
  if (!src) return <span ref={placeholder} className={className} aria-busy="true" aria-label={tx("Loading photo")} />;
  return (
    <button type="button" aria-label={label} onClick={onOpen} className={className}>
      <img alt={alt} src={src} className={imageClass} onError={() => setFailed(true)} />
      {children}
    </button>
  );
}

function SignedPhoto({ url, alt, label, className, imageClass, refresh, onOpen, children }: PhotoButtonProps) {
  const tx = useSiteText();
  // Keep successful and in-flight images stable. After a failure, follow the
  // next link returned by Refresh reports, even without a per-photo retry.
  const [source, setSource] = useState<string | null>(url);
  const [failed, setFailed] = useState<string | null>(null);
  const current = source ?? url;
  if (failed === current) return (
    <button type="button" className={`${className} border border-[#D8E8D9] bg-[#F2F7F0] text-xs font-semibold leading-4 text-[#315B42]`}
      aria-label={tx("Retry {0}", label.replace(/^Open /, ""))} onClick={() => {
        setFailed(null);
        refresh();
      }}>
      {tx("Retry photo")}
    </button>
  );
  return (
    <button type="button" aria-label={label} onClick={onOpen} className={className}>
      <img alt={alt} loading="lazy" src={current} className={imageClass} onLoad={() => {
        if (source === null) { setSource(current); setFailed(null); }
      }} onError={() => {
        setSource(null);
        setFailed(current);
      }} />
      {children}
    </button>
  );
}

export function GroomingPhotos({ pet, photos, compact = false, onRefresh }: Props) {
  const tx = useSiteText();
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const items = photos.map((photo, index) => {
    const src = buildImageUrl(photo.url);
    const label = AREA_LABELS[photo.area] ?? photo.area;
    return { ...photo, src, label, key: identity(src), position: index + 1 };
  });
  const current = items.find(item => item.key === selected);
  const show = (index: number) => {
    if (!items[index]) return;
    setZoom(false);
    setSelected(items[index].key);
  };
  const photoButton = "relative block shrink-0 overflow-hidden rounded-lg bg-[#EDF4EC] focus-visible:outline-2 focus-visible:outline-[#315B42]";
  return (
    <Dialog open={!!current} onOpenChange={open => { if (!open) setSelected(null); }}>
      <div className={compact ? "grid gap-3 sm:grid-cols-2" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"}>
        {items.map(({ src, key, label, position, description }) => (
          <figure key={key} className={compact ? "flex min-w-0 gap-3 rounded-lg bg-[#FAFBF9] p-2.5" : "min-w-0"}>
            <PhotoButton url={src} alt={compact ? label : `${pet} · ${label}`}
              label={tx("Open {0} photo {1}", label, position)} refresh={onRefresh}
              className={`${photoButton} ${compact ? "size-16" : "aspect-square w-full"}`}
              imageClass="size-full object-cover"
              onOpen={() => {
                trigger.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
                show(position - 1);
              }}>
              <span className="absolute bottom-1 right-1 rounded bg-black/60 p-1 text-white"><Expand className="size-3" aria-hidden /></span>
            </PhotoButton>
            <figcaption className="mt-1 min-w-0 break-words text-xs leading-5 text-[#526B57]">
              <strong className="block text-[#315B42]">{tx(label)}</strong>
              <span className="whitespace-pre-wrap">{tx(description)}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {current && (
        <DialogContent showCloseButton={false}
          onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}
          onKeyDown={event => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              if (zoom) return;
              event.preventDefault();
              show(event.key === "ArrowLeft" ? current.position - 2 : current.position);
            }
          }}
          className="grid-cols-[minmax(0,1fr)] max-h-[92dvh] max-w-[calc(100%-1rem)] gap-3 overflow-y-auto rounded-2xl border-0 bg-white p-3 text-[#315B42] sm:max-w-3xl sm:p-5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <DialogTitle className="min-w-0 break-words font-comfortaa text-base">{pet} · {tx(current.label)}</DialogTitle>
            <DialogClose className="grid size-11 shrink-0 place-items-center rounded-full bg-[#F2F7F0]" aria-label={tx("Close photo")}><X className="size-5" /></DialogClose>
          </div>
          <div key={current.key} className="min-w-0 overflow-auto rounded-xl bg-[#142C22]">
            <PhotoButton url={current.src} alt={`${pet} · ${current.label}`} label={zoom ? tx("Fit photo") : tx("Zoom in")}
              refresh={onRefresh} onOpen={() => setZoom(!zoom)}
              className={zoom ? "relative block h-[102dvh] w-[200%] cursor-zoom-out" : "relative block h-[51dvh] w-full cursor-zoom-in"}
              imageClass="size-full object-contain">
              <span className="absolute bottom-2 right-2 rounded-lg bg-black/60 p-2 text-white">
                {zoom ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
              </span>
            </PhotoButton>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <button type="button" aria-label={tx("Previous photo")} disabled={current.position === 1}
              onClick={() => show(current.position - 2)} className="grid size-11 place-items-center rounded-full bg-[#EAF4EA] disabled:opacity-40"><ChevronLeft /></button>
            <span aria-live="polite">{current.position}{" " + tx("of") + " "}{items.length}</span>
            <button type="button" aria-label={tx("Next photo")} disabled={current.position === items.length}
              onClick={() => show(current.position)} className="grid size-11 place-items-center rounded-full bg-[#EAF4EA] disabled:opacity-40"><ChevronRight /></button>
          </div>
          <DialogDescription className="whitespace-pre-wrap break-words text-sm text-[#526B57]">
            {current.description || tx("No additional observation recorded.")}
          </DialogDescription>
        </DialogContent>
      )}
    </Dialog>
  );
}
