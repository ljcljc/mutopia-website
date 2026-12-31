import { useSiteText } from "@/i18n/language";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, Images, PawPrint, Store } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { BrownOutlineButton, OrangeButton } from "@/components/common";
import { Spinner } from "@/components/common/Spinner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import {
  deleteStoreVisitPhoto,
  getStoreVisit,
  submitStoreVisit,
  updateStoreVisitPhoto,
  uploadStoreVisitPhoto,
  type InspectionArea,
  type InspectionPhotoClassification,
  type InspectionPhotoOut,
  type StoreVisitOut,
  type StoreVisitPhotoOut,
} from "@/lib/api";
import { useSalonWriteRecovery } from "@/hooks/useSalonWriteRecovery";
import { useSalonDraft } from "@/hooks/useSalonDraft";
import { useSalonDraftAccess } from "@/hooks/useSalonDraftAccess";
import { prepareSalonPhoto, salonPhotoTypes } from "@/lib/salonPhoto";
import { InspectionAreaSection } from "@/modules/groomer/components/InspectionAreaSection";
import { InspectionPhotoReview } from "@/modules/groomer/components/InspectionPhotoReview";
import { INSPECTION_STEPS, OBSERVATION_GROUPS } from "@/modules/groomer/photoHealthConfig";

const STEP_NUMBERS = [1, 2, 3, 4, 5] as const;
const IMPRESSIONS = [
  ["grade_a", "Grade A: Optimal", "Healthy and stable. Routine grooming only."],
  ["grade_b", "Grade B: Minor Care", "Minor findings or targeted coat care may help."],
  ["grade_c", "Grade C: Attention Needed", "Persistent concerns should be discussed with a veterinarian."],
  ["grade_d", "Grade D: High Risk", "A veterinarian should assess significant or worsening concerns."],
] as const;

function toStoreArea(area: InspectionArea) {
  return area === "skin" ? "coat_skin" : area;
}

function toInspectionArea(area: string): InspectionArea {
  return (area === "coat_skin" ? "skin" : area) as InspectionArea;
}

function toInspectionPhoto(photo: StoreVisitPhotoOut): InspectionPhotoOut {
  return {
    id: photo.id,
    area: toInspectionArea(photo.area),
    url: photo.url,
    original_filename: photo.original_filename,
    source_mime_type: photo.source_mime_type,
    normalized_mime_type: photo.source_mime_type || "image/jpeg",
    size_bytes: photo.size_bytes,
    classification: photo.classification ?? "normal",
    finding_hints: photo.finding_hints ?? [],
    description: photo.description ?? "",
    confirmed: true,
  };
}

function getConfigForArea(area: InspectionArea) {
  return Object.values(INSPECTION_STEPS).flatMap((step) => step.areas).find((item) => item.area === area) ?? null;
}

const previewVisit: StoreVisitOut = {
  id: -1,
  status: "draft",
  pet_id: -1,
  pet_name: "Mochi",
  store_name: "Cedar Paws Studio",
  store_address: "Vancouver, BC",
  store_email: "hello@cedarpaws.example",
  observations: {},
  overall_note: "",
  handover_note: "",
  overall_professional_impression: "",
  analysis_status: "not_started",
  analysis_results: {},
  analysis_summary: "",
  partner_claimed: false,
  created_at: new Date().toISOString(),
  photos: [],
};

// The submit API also checks the per-area AI limit and the description.
// Use the same rules on re-entry, on every step, and at final submission.
function photoIssue(step: number, photos: StoreVisitPhotoOut[]) {
  for (const { area, label } of INSPECTION_STEPS[step].areas) {
    const images = photos.filter((photo) => photo.area === toStoreArea(area));
    const name = label.replace(/ photo$/i, "");
    if (!images.length) {
      return { step, photoId: null, message: `Add a photo for ${name} before continuing.` };
    }
    const selected = images.filter((photo) => photo.classification === "ai_scan");
    const target = selected[2] ?? selected.find((photo) => !photo.description?.trim());
    if (target) {
      const detail = selected.length > 2
        ? "Select up to two photos for AI Check in this area."
        : "Add a short note about what you noticed for AI Check.";
      return {
        step,
        photoId: target.id,
        message: `${name} · photo ${images.indexOf(target) + 1}. ${detail}`,
      };
    }
  }
  return null;
}

export default function StoreVisitInspection({ previewMode = false }: { previewMode?: boolean }) {
  const [searchParams] = useSearchParams();
  const token = previewMode ? null : searchParams.get("token");
  // Changing only the query string does not unmount the route. Never carry
  // another pet's photos, notes, pending saves or review dialog across visits.
  return <InspectionDraft key={previewMode ? "sample" : "visit-" + token} token={token} previewMode={previewMode} />;
}

function InspectionDraft({ token, previewMode }: { token: string | null; previewMode: boolean }) {
  const tx = useSiteText();
  const location = useLocation();
  const previewContext = location.state as { previewPetName?: string; previewBusinessName?: string; previewContactEmail?: string } | null;
  const navigate = useNavigate();
  const [visit, setVisit] = useState<StoreVisitOut | null>(null);
  const [photos, setPhotos] = useState<StoreVisitPhotoOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadProgress, setUploadProgress] = useState("");
  const uploading = useRef(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [returnToNotes, setReturnToNotes] = useState(false);
  const [step, setStep] = useState<number>(1);
  const draft = useSalonDraft(token);
  const { restore } = draft;
  const {
    overall_professional_impression: overallProfessionalImpression,
    observation_tags: observationTags,
    overall_note: overallNote,
    handover_note: handoverNote,
  } = draft.fields;
  const [reviewPhotoId, setReviewPhotoId] = useState<number | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const photoWrites = useRef(Promise.resolve());
  const finishPhotoCheck = useRef<((result: StoreVisitOut | null) => void) | null>(null);
  useEffect(() => {
    if (draft.readOnly) finishPhotoCheck.current?.(null);
  }, [draft.readOnly]);
  // Queued edits can run before React renders the previous acknowledgment.
  // Keep only the revision here, never replace newer text with a late reply.
  const savedVersions = useRef(new Map<number, string>());
  const photoVersion = (photo: StoreVisitPhotoOut) => savedVersions.current.get(photo.id) ?? photo.photo_version;
  const [submitting, setSubmitting] = useState(false);
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const previewPhotoId = useRef(-1);
  const previewObjectUrls = useRef(new Set<string>());

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const urls = previewObjectUrls.current;
    return () => {
      mounted.current = false;
      finishPhotoCheck.current?.(null);
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (previewMode) {
      setVisit({
        ...previewVisit,
        pet_name: previewContext?.previewPetName || previewVisit.pet_name,
        store_name: previewContext?.previewBusinessName || previewVisit.store_name,
        store_email: previewContext?.previewContactEmail || previewVisit.store_email,
      });
      setPhotos([]);
      setLoading(false);
      return;
    }
    if (!token) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    getStoreVisit(token).then((result) => {
      if (!current) return;
      if (result.status !== "draft") {
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
        return;
      }
      setVisit(result);
      savedVersions.current.clear();
      setPhotos(result.photos);
      restore(result);
      const firstIncompleteStep = STEP_NUMBERS.find((number) => photoIssue(number, result.photos));
      setStep(firstIncompleteStep ?? 6);
      setReturnToNotes(result.photos.length > 0);
    }).catch(() => {
      if (current) setVisit(null);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [attempt, navigate, restore, previewContext?.previewBusinessName, previewContext?.previewContactEmail, previewContext?.previewPetName, previewMode, token]);

  const inspectionPhotos = useMemo(() => photos.map(toInspectionPhoto), [photos]);
  const activePhoto = inspectionPhotos.find((photo) => photo.id === reviewPhotoId) ?? null;
  const activePhotoConfig = activePhoto ? getConfigForArea(activePhoto.area) : null;
  const issues = useMemo(() => STEP_NUMBERS.map((number) => photoIssue(number, photos)), [photos]);
  const stepIssue = issues[step - 1];
  const completedStepCount = issues.filter((issue) => !issue).length;
  const recovery = useSalonWriteRecovery(token, draft.handleConflict);
  // A lost write reply already has its own read and retry path.
  useSalonDraftAccess(recovery.checking || draft.status === "closed" ? null : token, visit);
  const [notice, setNotice] = useState("");
  const noticeRef = useRef<HTMLDivElement>(null);
  const busy = Boolean(uploadProgress) || savingPhoto || removingPhoto || submitting || draft.readOnly || recovery.checking;
  const message = recovery.checking
    ? recovery.failed
      ? "We couldn’t check what was saved. Keep this page open and check again when connected."
      : "Checking what was saved…"
    : notice;

  useEffect(() => {
    if (message) {
      noticeRef.current?.focus({ preventScroll: true });
      noticeRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [message]);

  const reconcile = (action:
    | { kind: "upload"; remaining: number; area: string }
    | { kind: "remove"; id: number }
    | { kind: "submit" }
  ) => {
    if (!mounted.current || !visit || !token) return;
    setReviewPhotoId(null);
    recovery.check(visit, (current) => {
      if (current.status === "submitted") {
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
        return;
      }
      if (draft.getVersion() && current.draft_version !== draft.getVersion()) {
        draft.handleConflict({ status: 409 });
        return;
      }

      // Use the server's set of photo IDs and fresh links, but keep local
      // annotations on surviving images. Never restore stale final notes.
      setPhotos((existing) => {
        const byId = new Map(existing.map(p => [p.id, p]));
        return current.photos.map(p => {
          const local = byId.get(p.id);
          return local && local.area === p.area ? { ...local, url: p.url } : p;
        });
      });
      if (action.kind === "upload") {
        const extra = action.remaining === 0 ? "" : action.remaining === 1
          ? " 1 more photo was not uploaded." : ` ${action.remaining} more photos were not uploaded.`;
        const target = STEP_NUMBERS.find(n => INSPECTION_STEPS[n].areas.some(a => toStoreArea(a.area) === action.area));
        if (target) setStep(target);
        setNotice("Upload interrupted. Check the saved photos below and add only missing ones. Use a JPG, PNG or WebP image up to 10 MB." + extra);
      } else if (action.kind === "remove") {
        setNotice(current.photos.some(p => p.id === action.id)
          ? tx("The photo is still saved. Remove it again if needed.")
          : tx("The photo was removed. Check this area before continuing."));
      } else {
        const changed = STEP_NUMBERS.find(n => INSPECTION_STEPS[n].areas.some(({area}) => {
          const ids = (items: StoreVisitPhotoOut[]) => items.filter(p => p.area === toStoreArea(area)).map(p => p.id).sort().join(",");
          return ids(photos) !== ids(current.photos);
        }));
        if (changed) {
          setStep(changed);
          setReturnToNotes(true);
          setNotice(tx("The saved photos changed. Review the photos below before submitting again."));
        } else {
          setNotice(tx("This report is still a draft. Check the notes, then submit again when ready."));
        }
      }
    });
  };

  const uploadPhotos = async (area: InspectionArea, files: File[]) => {
    if (files.length === 0 || busy || uploading.current) return;
    if (previewMode) {
      const uploaded = files.map((file) => {
        const url = URL.createObjectURL(file);
        previewObjectUrls.current.add(url);
        return {
          id: previewPhotoId.current--,
          area: toStoreArea(area),
          url,
          original_filename: file.name,
          source_mime_type: file.type,
          size_bytes: file.size,
          classification: "normal" as const,
          finding_hints: [],
          description: "",
        };
      });
      setPhotos((current) => [...current, ...uploaded]);
      return;
    }
    if (!token) return;
    const storeArea = toStoreArea(area);
    setNotice("");
    const label = getConfigForArea(area)?.label.replace(/ photo$/i, "") ?? "Inspection";
    uploading.current = true;
    try {
      for (const [index, selectedFile] of files.entries()) {
        const position = (index + 1) + " of " + files.length;
        setUploadProgress(label + " · preparing photo " + position);
        let compressed: File;
        try {
          compressed = await prepareSalonPhoto(selectedFile);
        } catch {
          if (!mounted.current) return;
          const left = files.length - index - 1;
          const skipped = left ? " " + left + (left === 1 ? " more photo was" : " more photos were") + " not uploaded." : "";
          setReviewPhotoId(null);
          setNotice(label + " · photo " + position + " couldn’t be prepared." + skipped +
            " Check the saved photos, then add only the missing ones as JPG, PNG or WebP (up to 10 MB each).");
          return;
        }
        if (!mounted.current) return;
        setUploadProgress(label + " · uploading photo " + position);
        try {
          const uploaded = await uploadStoreVisitPhoto(token, storeArea, compressed);
          if (!mounted.current) return;
          if (!uploaded?.id || uploaded.area !== storeArea) throw new Error("Unconfirmed upload");
          setPhotos((current) => [...current, uploaded]);
        } catch {
          reconcile({ kind: "upload", area: storeArea, remaining: files.length - index - 1 });
          return;
        }
      }
    } finally {
      uploading.current = false;
      if (mounted.current) setUploadProgress("");
    }
  };

  const removePhoto = async (photoId: number) => {
    if (previewMode) {
      const removed = photos.find((photo) => photo.id === photoId);
      if (removed?.url.startsWith("blob:")) {
        URL.revokeObjectURL(removed.url);
        previewObjectUrls.current.delete(removed.url);
      }
      setPhotos((current) => current.filter((photo) => photo.id !== photoId));
      return;
    }
    if (!token) return;
    if (busy) return;
    setNotice("");
    setRemovingPhoto(true);
    try {
      const target = photos.find(p => p.id === photoId);
      if (!target) return;
      await deleteStoreVisitPhoto(token, photoId, photoVersion(target));
      savedVersions.current.delete(photoId);
      setPhotos((current) => current.filter((photo) => photo.id !== photoId));
    } catch (error) {
      if (!mounted.current) return;
      if ((error as { status?: number } | null)?.status === 409) draft.handleConflict(error);
      else reconcile({ kind: "remove", id: photoId });
    } finally {
      setRemovingPhoto(false);
    }
  };

  const updatePhoto = async (
    photoId: number,
    classification: InspectionPhotoClassification,
    hints: string[],
    description: string
  ) => {
    // A response to selecting AI Check can arrive after typing starts.
    // Keep the current draft and send changes in the order they were made.
    const changes = { classification, finding_hints: hints, description };
    setPhotos((current) => current.map((photo) => photo.id === photoId ? { ...photo, ...changes } : photo));
    if (previewMode || !token) return;
    setSavingPhoto(true);
    const write = photoWrites.current.then(async () => {
      const target = photos.find(p => p.id === photoId);
      if (!mounted.current || draft.isBlocked() || !target) return;
      const expected = photoVersion(target);
      const warnUnconfirmed = () => toast.error(tx("Could not save this photo’s notes. Your edits are still here. Check them before submitting."));
      try {
        const saved = await updateStoreVisitPhoto(token, photoId, {
          ...changes,
          expected_photo_version: expected,
        });
        if (saved?.id === photoId && saved.photo_version) {
          savedVersions.current.set(photoId, saved.photo_version);
          return;
        }
        if (!expected) return; // Older servers don't issue photo revisions.
      } catch (error) {
        if (!mounted.current) return;
        const status = (error as { status?: number } | null)?.status;
        if (status !== 404 && draft.handleConflict(error)) return;
        const uncertain = !status || status === 404 || status === 408 || status >= 500;
        if (!expected || !uncertain) {
          warnUnconfirmed();
          return;
        }
      }

      // The PUT may already have committed. Keep the queue paused through
      // reconnect, and never adopt a different groomer's newer revision.
      if (!mounted.current || !visit || draft.isBlocked()) return;
      setReviewPhotoId(null);
      const current = await new Promise<StoreVisitOut | null>(resolve => {
        finishPhotoCheck.current = resolve;
        recovery.check(visit, resolve);
      });
      finishPhotoCheck.current = null;
      if (!current || !mounted.current || draft.isBlocked()) return;
      if (current.status === "submitted") {
        draft.handleConflict({ status: 404 });
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
        return;
      }
      const saved = current.photos.find(p => p.id === photoId && p.area === target.area);
      if (!saved?.photo_version) {
        draft.handleConflict({ status: 409 });
        return;
      }
      const forScan = classification === "ai_scan";
      const matches = saved.classification === classification
        && saved.description === (forScan ? description.trim() : "")
        && JSON.stringify(saved.finding_hints) === JSON.stringify(forScan ? [...new Set(hints)] : []);
      if (matches) {
        savedVersions.current.set(photoId, saved.photo_version);
      } else if (saved.photo_version !== expected) {
        draft.handleConflict({ status: 409 });
      } else {
        warnUnconfirmed();
      }
    });
    photoWrites.current = write;
    await write;
    if (photoWrites.current === write) setSavingPhoto(false);
  };

  const updatePhotoDescription = (photoId: number, description: string) => {
    setPhotos((current) => current.map((photo) => photo.id === photoId ? { ...photo, description } : photo));
  };

  const saveObservationTags = (tags: string[]) => draft.edit({ observation_tags: tags });

  const reviewIssue = (issue: NonNullable<ReturnType<typeof photoIssue>>) => {
    setStep(issue.step);
    if (issue.photoId !== null) setReviewPhotoId(issue.photoId);
    else toast.error(issue.message);
  };

  const showNotes = () => {
    setNotice("");
    const issue = issues.find((item) => item !== null);
    if (issue) return reviewIssue(issue);
    setReturnToNotes(true);
    setStep(6);
  };

  const goToNextStep = () => {
    if (busy) return;
    setNotice("");
    if (stepIssue) return reviewIssue(stepIssue);
    if (step < 5) setStep(step + 1);
    else showNotes();
  };

  const submit = async () => {
    if (busy || !visit || (!previewMode && !token)) return;
    const issue = issues.find((item) => item !== null);
    if (issue) return reviewIssue(issue);
    if (!overallProfessionalImpression) {
      toast.error(tx("Choose your overall professional impression first."));
      setStep(6);
      return;
    }
    if (previewMode) {
      setPreviewSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (!token) return;
    setNotice("");
    setSubmitting(true);
    try {
      if (!(await draft.flush()) || !mounted.current) {
        if (mounted.current) setSubmitting(false);
        return;
      }
      const receipt = await submitStoreVisit(token, {
        expected_draft_version: draft.getVersion(),
        observations: {},
        overall_note: overallNote,
        handover_note: handoverNote,
        overall_professional_impression: overallProfessionalImpression,
        observation_tags: observationTags,
        photos: photos.map((photo) => ({
          id: photo.id,
          expected_photo_version: photoVersion(photo),
          classification: photo.classification ?? "normal",
          finding_hints: photo.finding_hints ?? [],
          description: photo.description ?? "",
        })),
      });
      if (!mounted.current) return;
      if (!receipt?.success || receipt.visit_id !== visit.id) throw new Error("Unconfirmed submission");
      navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
    } catch (error) {
      if (!mounted.current) return;
      const status = (error as { status?: number } | null)?.status;
      if (status === 409) draft.handleConflict(error);
      else reconcile({ kind: "submit" });
      setSubmitting(false);
    }
  };

  if (loading) return <div className="flex min-h-[60vh] items-center justify-center"><Spinner /></div>;

  if (draft.status === "closed") {
    return (
      <main role="alert" className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="font-comfortaa text-xl font-bold text-[#315B42]">{tx("This report is no longer editable")}</h1>
        <p className="mt-3 text-sm text-[#526B57]">{tx("Check whether it was submitted. If the link expired, ask the pet owner for a new QR code.")}</p>
      </main>
    );
  }

  if (previewMode && previewSubmitted) {
    return (
      <main className="mx-auto flex min-h-[60vh] w-full max-w-[720px] flex-col items-center gap-5 px-4 py-10 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-[#E4F1E2] text-[#548454]"><Check className="size-7" /></span>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#6A9B6D]"><PawPrint className="size-4" />{" " + tx("Sample salon handoff")}</p>
        <h1 className="font-comfortaa text-2xl font-bold text-[#4A3C2A]">{tx("Grooming report submitted")}</h1>
        <p className="max-w-xl text-sm leading-6 text-[#64748B]">{tx("This preview shows the completed handoff and the next step for a salon that wants to keep its client and pet records together.")}</p>
        <section className="w-full rounded-2xl border border-[#D8E8D9] bg-[#F7FBF7] p-5 text-left">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]"><Store className="size-4" /> {visit?.store_name}</p>
          <h2 className="mt-2 font-comfortaa text-lg font-bold text-[#315B42]">{visit?.pet_name}{" " + tx("· grooming summary")}</h2>
          <p className="mt-2 text-sm leading-6 text-[#66796A]">{overallProfessionalImpression ? IMPRESSIONS.find(([value]) => value === overallProfessionalImpression)?.[1] : tx("Professional impression recorded")}. {photos.length}{" " + tx("inspection photos and") + " "}{observationTags.length}{" " + tx("observation tags are included in this sample.")}</p>
          {handoverNote.trim() && <p className="mt-3 rounded-lg bg-white p-3 text-sm leading-5 text-[#526B57]">{handoverNote}</p>}
          <p className="mt-4 rounded-lg border border-dashed border-[#BDD4C0] bg-white px-3 py-2 text-xs leading-5 text-[#718174]">{tx("Preview only · Nothing was uploaded, saved, or sent to an AI service.")}</p>
        </section>
        <div className="w-full rounded-2xl border border-[#D8E8D9] bg-white p-5 text-left">
          <p className="text-xs font-bold uppercase tracking-wide text-[#4E8060]">{tx("Continue as a salon")}</p>
          <h2 className="mt-2 font-comfortaa text-lg font-bold text-[#315B42]">{tx("Keep the pets you serve in one workspace")}</h2>
          <p className="mt-2 text-sm leading-6 text-[#66796A]">{tx("Create a salon partner profile to organize client pet records and share local services and promotions.")}</p>
          <Link to="/partner/onboarding-preview?source=scan" state={{ onboardingPreview: { businessName: visit?.store_name, contactEmail: visit?.store_email } }} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white">{tx("Preview salon setup") + " "}<ArrowRight className="size-4" /></Link>
        </div>
        <Link to="/partner/preview" className="text-sm font-semibold text-[#3F7652]">{tx("Return to salon workspace")}</Link>
      </main>
    );
  }

  if ((!token && !previewMode) || !visit) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <h2 className="font-comfortaa text-[22px] font-bold text-[#4a3c2a]">{tx("This visit link is unavailable")}</h2>
        <p className="max-w-[380px] text-[14px] text-[#64748B]">{token ? tx("Check your connection and try again. If the link has expired, ask the owner for a new QR code.") : tx("Ask the pet owner to create a new store visit QR code.")}</p>
        {token && (
          <button type="button" onClick={() => setAttempt((n) => n + 1)}
            className="min-h-11 rounded-xl bg-[#315B42] px-5 text-sm font-bold text-white">
            {tx("Try again")}
          </button>
        )}
      </div>
    );
  }

  const stepConfig = step >= 1 && step <= 5 ? INSPECTION_STEPS[step] : null;
  const stepTitle = stepConfig?.title ?? "Notes & report";

  return (
    <main className="min-h-screen bg-[#315B42] pb-20">
      <AccountContentContainer className="px-4 pb-8 pt-4 sm:px-6">
        {previewMode && <p className="mb-4 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs leading-5 text-white">{tx("Preview only · photo changes stay in this browser session. No report is saved and AI analysis is not run.")}</p>}
        <nav aria-label={tx("Breadcrumb")} className="flex flex-wrap items-center [overflow-wrap:anywhere] gap-2 font-comfortaa text-sm font-bold text-white">
          <PawPrint className="size-4" aria-hidden="true" />
            <span>{previewMode ? tx("Sample salon QR") : tx("In-store grooming")}</span><span aria-hidden="true">›</span><span>{visit.pet_name}{tx("’s report")}</span>
        </nav>

        <header className="mt-5 rounded-2xl bg-white p-4 shadow-lg [overflow-wrap:anywhere] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#315B42]">{tx("Step") + " "}{Math.min(step, 6)}{" " + tx("of 6 ·") + " "}{visit.store_name}{previewMode ? (" " + tx("· Preview")) : ""}</p><h1 className="mt-1 font-comfortaa text-2xl font-bold text-[#4A3C2A]">{stepTitle}</h1><p className="mt-2 text-sm leading-6 text-[#6B625D]">{tx("The same inspection sequence used for At Your Door Grooming.") + " "}{previewMode ? tx("Try the photo and note interactions locally; no information is saved.") : tx("Photos and notes will be attached to {0}’s care record.", visit.pet_name)}</p></div>
            <span className="rounded-full bg-[#EAF4EA] px-3 py-1.5 text-xs font-bold text-[#315B42]">{completedStepCount}/5 photo steps complete</span>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#E7F0E7]"><div className="h-full rounded-full bg-[#315B42] transition-all" style={{ width: `${(Math.min(step, 6) / 6) * 100}%` }} /></div>
        </header>

        {uploadProgress && (
          <p role="status" className="mt-4 rounded-xl bg-[#F1F8F1] px-4 py-3 text-sm font-semibold text-[#315B42]">
            {uploadProgress}
          </p>
        )}

        {message && (
          <div ref={noticeRef} tabIndex={-1} role={recovery.failed ? "alert" : "status"}
            className="mt-4 flex scroll-my-24 flex-wrap items-center gap-3 rounded-2xl bg-white p-4 text-sm leading-6 text-[#315B42]">
            <p className="min-w-0 flex-[1_1_200px]">{tx(message)}</p>
            {recovery.failed && (
              <button type="button" onClick={recovery.retry}
                className="min-h-11 rounded-xl bg-[#315B42] px-4 font-semibold text-white">{tx("Check again")}</button>
            )}
          </div>
        )}

        {draft.status === "conflict" && photos.some(p => p.description?.trim()) && (
          <ul className="mt-3 space-y-2 rounded-xl bg-white p-4 text-sm" aria-label={tx("AI Scan description")}>
            {photos.filter(p => p.description?.trim()).map(p => (
              <li key={p.id}>
                <strong>{tx(getConfigForArea(toInspectionArea(p.area))?.label ?? "AI Scan description")}</strong>
                <p className="select-text whitespace-pre-wrap break-words">{p.description}</p>
              </li>
            ))}
          </ul>
        )}
        {token && step !== 6 && draft.status !== "idle" && (
          <DraftNotice draft={draft} supported={Boolean(visit.draft_version)} submitting={submitting} />
        )}

        {stepConfig ? (
          <div className="mt-5 space-y-5">
            {stepIssue && stepIssue.photoId !== null && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F1F8F1] p-4 text-sm font-medium text-[#315B42]">
                <p className="min-w-0 flex-[1_1_200px]">{stepIssue.message}</p>
                <button type="button" disabled={busy} onClick={() => reviewIssue(stepIssue)}
                  className="min-h-11 rounded-xl bg-[#315B42] px-4 font-bold text-white disabled:opacity-60">
                  {tx("Review photo")}
                </button>
              </div>
            )}
            {step === 2 ? (
              <section className="rounded-xl bg-white p-4 shadow-lg sm:p-5">
                <h2 className="font-comfortaa text-base font-semibold text-[#4A3C2A]">{tx("Left and right ears — after-grooming photos")}</h2>
                <p className="mt-1 text-xs text-[#6B625D]">{tx("Capture both ears in this step, then review and annotate each photo.")}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {stepConfig.areas.map((config) => {
                    const areaPhotos = photos.filter((photo) => photo.area === toStoreArea(config.area));
                    return (
                      <div key={config.area} className="rounded-xl border border-[#D8E8D9] bg-[#FAFAFA] p-3">
                        <h3 className="mb-3 text-sm font-bold text-[#4A3C2A]">{tx(config.label)}</h3>
                        <div className="grid grid-cols-2 gap-2">
                          {areaPhotos.map((photo) => (
                            <div key={photo.id} className="relative">
                              <button type="button" disabled={busy} onClick={() => setReviewPhotoId(photo.id)} className="block aspect-square w-full overflow-hidden rounded-lg border border-[#D8E8D9]"><img src={photo.url} alt={config.label} className="size-full object-cover" /></button>
                              <button type="button" disabled={busy} onClick={() => void removePhoto(photo.id)} className="mt-1 w-full text-left text-xs font-semibold text-[#315B42]">{tx("Remove photo")}</button>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {(["camera", "library"] as const).map(source => {
                            const camera = source === "camera";
                            const title = camera ? "Take photo" : "Choose photos";
                            const Icon = camera ? Camera : Images;
                            return (
                              <label key={source} className={`flex min-h-11 flex-1 basis-28 items-center justify-center gap-1.5 rounded-lg border border-[#A7C5AA] bg-white px-2 py-2 text-center text-xs font-semibold text-[#315B42] focus-within:ring-2 focus-within:ring-[#315B42] ${busy ? "cursor-wait opacity-60" : "cursor-pointer"}`}>
                                <input type="file" accept={salonPhotoTypes} capture={camera ? "environment" : undefined}
                                  multiple={!camera} aria-label={title + (" " + tx("for") + " ") + config.label}
                                  className="sr-only" disabled={busy} onChange={event => {
                                    const files = Array.from(event.currentTarget.files ?? []);
                                    event.currentTarget.value = "";
                                    void uploadPhotos(config.area, files);
                                  }} />
                                <Icon className="size-4 shrink-0" aria-hidden />{tx(title)}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : stepConfig.areas.map((config) => (
              <InspectionAreaSection
                key={config.area}
                config={config}
                photos={inspectionPhotos.filter((photo) => photo.area === config.area)}
                disabled={busy}
                onFilesSelected={(files) => void uploadPhotos(config.area, files)}
                onRemove={(photo) => void removePhoto(photo.id)}
                onOpen={(photo) => setReviewPhotoId(photo.id)}
              />
            ))}
            <div className="flex flex-wrap justify-between gap-3 rounded-xl bg-white p-4 shadow-lg">
              <BrownOutlineButton disabled={step === 1 || busy} onClick={() => { setNotice(""); setStep((current) => Math.max(1, current - 1)); }}><ArrowLeft className="mr-2 size-4" />{" " + tx("Previous")}</BrownOutlineButton>
              {returnToNotes && completedStepCount === 5 && step < 5 && (
                <button type="button" disabled={busy} onClick={showNotes}
                  className="min-h-11 px-3 text-sm font-bold text-[#315B42] underline underline-offset-4 disabled:opacity-60">
                  {tx("Back to notes")}
                </button>
              )}
              <OrangeButton className="h-auto min-h-12 max-w-full px-4" disabled={busy} onClick={goToNextStep}><span className="inline-flex items-center justify-center">{uploadProgress ? tx("Uploading…") : step === 5 ? tx("Add Notes & Generate Report") : tx("Next step")}<ArrowRight className="ml-2 size-4 shrink-0" /></span></OrangeButton>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <fieldset disabled={submitting || draft.readOnly || recovery.checking} className="min-w-0 space-y-5">
              <section className="rounded-2xl bg-white p-5 shadow-lg sm:p-6">
                <h2 className="font-comfortaa text-xl font-bold text-[#4A3C2A]">{tx("Overall professional impression")}</h2>
                <p className="mt-2 text-sm leading-6 text-[#6B625D]">{tx("This selection and the photo notes help the AI prepare a non-diagnostic grooming report.")}</p>
                <div className="mt-5 grid gap-3">
                  {IMPRESSIONS.map(([value, title, detail]) => {
                    const selected = overallProfessionalImpression === value;
                    return <button key={value} type="button" aria-pressed={selected} onClick={() => draft.edit({ overall_professional_impression: value })} className={`rounded-xl border-2 p-4 text-left transition-colors ${selected ? "border-[#3F7652] bg-[#EAF4EA]" : "border-[#D8E8D9] bg-white hover:bg-[#F7FBF7]"}`}><span className="block font-comfortaa text-sm font-bold text-[#4A3C2A]">{tx(title)}</span><span className="mt-1 block text-xs leading-5 text-[#6B625D]">{detail}</span></button>;
                  })}
                </div>
              </section>
              <section className="rounded-2xl bg-white p-5 shadow-lg sm:p-6">
                <h2 className="font-comfortaa text-base font-bold text-[#4A3C2A]">{tx("After-grooming observations")}</h2>
                <p className="mt-1 text-xs leading-5 text-[#6B625D]">{tx("Select any behaviour or health alerts noticed during grooming.")}</p>
                <div className="mt-4 space-y-4">{OBSERVATION_GROUPS.map((group) => <div key={group.label}><p className="mb-2 text-xs font-bold text-[#315B42]">{tx(group.label)}</p><div className="flex flex-wrap gap-2">{group.tags.map((tag) => { const selected = observationTags.includes(tag.value); return <button key={tag.value} type="button" aria-pressed={selected} onClick={() => void saveObservationTags(selected ? observationTags.filter((item) => item !== tag.value) : [...observationTags, tag.value])} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${selected ? "border-[#315B42] bg-[#EAF4EA] text-[#315B42]" : "border-[#D8E8D9] text-[#6B625D]"}`}>{tx(tag.label)}</button>; })}</div></div>)}</div>
                <label className="mt-5 block text-sm font-semibold text-[#4A3C2A]">{tx("Note for the grooming report")}<textarea value={overallNote} onChange={(event) => draft.edit({ overall_note: event.target.value })} maxLength={5000} rows={4} placeholder={tx("Add a brief note about the grooming service, coat condition, or anything the owner should know.")} className="mt-2 w-full resize-y rounded-xl border border-[#D8E8D9] p-3 text-sm font-normal outline-none focus:border-[#315B42]" /></label>
                <label className="mt-4 block text-sm font-semibold text-[#4A3C2A]">{tx("Handover note for the owner") + " "}<span className="font-normal text-[#6B625D]">{tx("(optional)")}</span><textarea value={handoverNote} onChange={(event) => draft.edit({ handover_note: event.target.value })} maxLength={5000} rows={3} placeholder={tx("Care advice or something to keep an eye on after today.")} className="mt-2 w-full resize-y rounded-xl border border-[#D8E8D9] p-3 text-sm font-normal outline-none focus:border-[#315B42]" /></label>
              </section>
            </fieldset>
            {token && (
              <DraftNotice draft={draft} supported={Boolean(visit.draft_version)} submitting={submitting} />
            )}
            <div className="flex flex-wrap justify-between gap-3 rounded-xl bg-white p-4 shadow-lg"><BrownOutlineButton disabled={busy} onClick={() => { setNotice(""); setStep(5); }}><ArrowLeft className="mr-2 size-4" />{" " + tx("Previous")}</BrownOutlineButton><OrangeButton className="h-auto min-h-12 max-w-full px-4" disabled={busy} loading={submitting} onClick={() => void submit()}><span className="inline-flex items-center justify-center"><Check className="mr-2 size-4 shrink-0" />{" " + tx("Submit & Generate Grooming Report")}</span></OrangeButton></div>
          </div>
        )}
      </AccountContentContainer>

      <InspectionPhotoReview
        photos={inspectionPhotos}
        activePhotoId={reviewPhotoId}
        config={activePhotoConfig}
        open={reviewPhotoId !== null && !draft.readOnly}
        onActivePhotoChange={setReviewPhotoId}
        onClose={() => setReviewPhotoId(null)}
        onChange={(photoId, classification, hints, description) => void updatePhoto(photoId, classification, hints, description)}
        onDescriptionChange={updatePhotoDescription}
        onAddPhoto={(files) => { if (activePhoto) void uploadPhotos(activePhoto.area, files); }}
        observationTags={observationTags}
        onObservationTagsChange={(tags) => void saveObservationTags(tags)}
        petName={visit.pet_name}
      />
    </main>
  );
}

function DraftNotice({draft, supported, submitting}: {
  draft: ReturnType<typeof useSalonDraft>;
  supported: boolean;
  submitting: boolean;
}) {
  const tx = useSiteText();
  const {status} = draft;
  const warnings = status === "error" || draft.readOnly;
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status === "conflict") alertRef.current?.focus();
  }, [status]);
  const messages = {
    idle: supported
      ? "Wait for Draft saved before leaving. Submit to add the report to the pet’s care history."
      : "Keep this page open until you submit the report. Autosave is unavailable.",
    pending: "Unsaved changes",
    saving: "Saving draft…",
    saved: "Draft saved. Submit the report when you’re ready.",
    error: "Couldn’t save the draft. Keep this page open and try again.",
    conflict: "This draft changed on another screen. Copy any notes you want to keep before reloading.",
    closed: "This report is no longer editable. Check whether it was submitted or the QR code expired.",
  };
  return (
    <div className={`mt-4 grid grid-cols-1 items-center gap-3 rounded-2xl border px-4 py-3 text-sm leading-5 sm:grid-cols-[minmax(0,1fr)_auto] ${
      warnings
        ? "border-[#EDC9B8] bg-[#FFF5EE] text-[#8F3828]"
        : "border-[#CDE2D1] bg-[#F1F8F1] text-[#315B42]"
    }`}>
      <p ref={alertRef} tabIndex={-1} className="min-w-0 break-words" role={warnings ? "alert" : "status"}>
        {tx(messages[status])}
      </p>
      {supported && status !== "closed" && (
        <button type="button"
          disabled={submitting || status === "idle" || status === "saving" || status === "saved"}
          className="min-h-11 rounded-xl bg-[#315B42] px-4 font-bold text-white disabled:opacity-60"
          onClick={() => status === "conflict" ? draft.reload() : void draft.flush()}>
          {status === "conflict" ? tx("Reload saved draft") : status === "error" ? tx("Try saving again") : tx("Save draft")}
        </button>
      )}
    </div>
  );
}
