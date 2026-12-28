import { useSiteText } from "@/i18n/language";
import { LoadingImage } from "@/components/common/LoadingImage";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { OrangeButton } from "@/components/common";
import { Icon } from "@/components/common/Icon";
import { Spinner } from "@/components/common/Spinner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { HttpError } from "@/lib/http";
import {
  compressInspectionImage,
  createInspectionImagePreview,
  createTemporaryPhotoId,
} from "@/lib/imageCompression";
import {
  deleteInspectionPhoto,
  getCheckInObservation,
  getGroomerBookingDetail,
  getPhotoHealthAnalysis,
  getPhotoHealthReportDraft,
  getPublishedPhotoHealthReport,
  fetchAuthenticatedBlob,
  getPhotoHealthInspection,
  retryPhotoHealthAnalysis,
  completeManualAnalysis,
  type ManualFindings,
  publishPhotoHealthReport,
  startPhotoHealthInspection,
  submitPhotoHealthInspection,
  updateInspectionPhoto,
  updatePhotoHealthReportInsights,
  uploadInspectionPhoto,
  type InspectionArea,
  type InspectionPhotoClassification,
  type InspectionPhotoOut,
  type PhotoHealthInspectionOut,
  type PhotoHealthReportDraftOut,
} from "@/lib/api";
import {
  InspectionAreaSection,
  type InspectionPhotoUploadState,
} from "@/modules/groomer/components/InspectionAreaSection";
import { InspectionPhotoReview } from "@/modules/groomer/components/InspectionPhotoReview";
import { PhotoHealthReportReview } from "@/modules/groomer/components/PhotoHealthReportReview";
import { PhotoHealthOverview } from "@/modules/groomer/components/PhotoHealthOverview";
import { PageLoadingCard } from "@/modules/groomer/components/PageLoadingCard";
import { INSPECTION_STEPS } from "@/modules/groomer/photoHealthConfig";

interface InspectionLocalDraft {
  currentStep: number;
  currentNote: string;
  handoverNote: string;
  overallProfessionalImpression: PhotoHealthInspectionOut["overall_professional_impression"];
  step6Phase: PhotoHealthInspectionOut["step6_phase"];
  observationTags: string[];
  photos: Array<
    Pick<
      InspectionPhotoOut,
      "id" | "classification" | "finding_hints" | "description" | "confirmed"
    >
  >;
  lastReviewPhotoId: number | null;
  panelSnap: "collapsed" | "default" | "expanded";
}

const inspectionDraftKey = (bookingId: number, petId: number) =>
  `photo-health-draft:${bookingId}:${petId}`;

function normalizeStep6Phase(
  value: unknown
): PhotoHealthInspectionOut["step6_phase"] {
  return value === "notes" ? "notes" : "impression";
}

function getPetCacheId(petSnapshot?: Record<string, unknown>): number | null {
  const value = petSnapshot?.id ?? petSnapshot?.pet_id;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function restoreLocalDraft(
  inspection: PhotoHealthInspectionOut,
  draft: InspectionLocalDraft
): PhotoHealthInspectionOut {
  const photoDrafts = new Map(draft.photos.map((photo) => [photo.id, photo]));
  return {
    ...inspection,
    current_step: Math.max(
      1,
      Math.min(6, draft.currentStep || inspection.current_step)
    ),
    current_note: draft.currentNote,
    handover_note: draft.handoverNote ?? inspection.handover_note,
    overall_professional_impression:
      draft.overallProfessionalImpression ??
      inspection.overall_professional_impression,
    step6_phase: normalizeStep6Phase(
      draft.step6Phase ?? inspection.step6_phase
    ),
    observation_tags: draft.observationTags,
    photos: inspection.photos.map((photo) => ({
      ...photo,
      ...photoDrafts.get(photo.id),
    })),
  };
}

function ReportPageShell({
  breadcrumbLabel,
  onDashboardClick,
  dashboardDialog,
  children,
}: {
  breadcrumbLabel: string;
  onDashboardClick?: () => void;
  dashboardDialog?: ReactNode;
  children: ReactNode;
}) {
  const tx = useSiteText();
  return (
    <main className="min-h-screen bg-[#633479] pb-28">
      <AccountContentContainer className="px-4 pb-8 pt-4 sm:px-6">
        <div className="space-y-4">
          <nav
            aria-label={tx("Breadcrumb")}
            className="flex items-center gap-1.5 whitespace-nowrap font-comfortaa text-[14px] font-bold leading-[20px] text-white"
          >
            {onDashboardClick ? (
              <button
                type="button"
                onClick={onDashboardClick}
                className="cursor-pointer transition-colors hover:text-[#FFE4C7]"
              >
                {tx("Dashboard")}
              </button>
            ) : (
              <Link
                to="/groomer/dashboard"
                className="transition-colors hover:text-[#FFE4C7]"
              >
                {tx("Dashboard")}
              </Link>
            )}
            <span aria-hidden="true">{">"}</span>
            <span className="truncate">{breadcrumbLabel}</span>
          </nav>
          {children}
        </div>
      </AccountContentContainer>
      {dashboardDialog}
    </main>
  );
}

function IncompleteHealthReportDialog({
  open,
  onKeepEditing,
  onLeave,
}: {
  open: boolean;
  onKeepEditing: () => void;
  onLeave: () => void;
}) {
  const tx = useSiteText();
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => !nextOpen && onKeepEditing()}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100%-32px)] max-w-[353px] rounded-[12px] border-none bg-white p-6 shadow-[0px_8px_12px_-5px_rgba(0,0,0,0.1)]"
      >
        <DialogTitle className="font-comfortaa text-[20px] font-normal leading-7 text-[#4A3C2A]">
          {tx("Incomplete Health Report")}
        </DialogTitle>
        <DialogDescription className="font-comfortaa text-[14px] leading-7 text-[#4A3C2A]">
          {tx("The owner is expecting their AI health assessment. Completing this now ensures a premium experience and locks in their payment.")}
        </DialogDescription>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onKeepEditing}
            className="h-12 rounded-full bg-[#C47B2D] px-4 font-comfortaa text-[14px] text-white transition-colors hover:bg-[#B66E24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C47B2D] focus-visible:ring-offset-2"
          >
            {tx("Keep Editing")}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="h-12 rounded-full border border-[#C47B2D] bg-white px-4 font-comfortaa text-[14px] text-[#C47B2D] transition-colors hover:bg-[#FFF7ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C47B2D] focus-visible:ring-offset-2"
          >
            {tx("Leave and defer to End of Day")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReportGenerationLoadingScreen() {
  const tx = useSiteText();
  return (
    <main
      className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#633479] px-6"
      role="status"
      aria-live="polite"
      aria-label={tx("Generating health report")}
    >
      <div className="flex w-full max-w-[400px] flex-col items-center gap-5 py-10 text-center">
        <Spinner
          size={48}
          color="#7DE0C3"
          showTrack
          trackOpacity={0.28}
        />
        <p className="font-comfortaa text-[14px] font-normal leading-5 text-white">
          {tx("Generating report.")}
          <br />
          {tx("It will take about 1-2 minutes.")}
        </p>
      </div>
    </main>
  );
}

function InspectionStepActions({
  disabled,
  previousDisabled = false,
  nextDisabled = false,
  nextLabel,
  previousLabel = "Previous",
  onNext,
  onPrevious,
}: {
  disabled: boolean;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  nextLabel: string;
  previousLabel?: string;
  onNext: () => void;
  onPrevious: () => void;
}) {
  return (
    <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-between">
      <button
        type="button"
        disabled={disabled || previousDisabled}
        onClick={onPrevious}
        className="h-12 w-full cursor-pointer rounded-full border border-white bg-transparent px-5 font-comfortaa text-[14px] text-white transition-colors hover:bg-white/10 active:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#633479] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 sm:max-w-[228px]"
      >
        {previousLabel}
      </button>
      <OrangeButton
        type="button"
        fullWidth
        disabled={disabled || nextDisabled}
        onClick={onNext}
        textSize={14}
        className="sm:max-w-[228px]"
      >
        {nextLabel}
      </OrangeButton>
    </div>
  );
}

export default function GroomerPhotoHealthInspectionPage() {
  const tx = useSiteText();
  const navigate = useNavigate();
  const bookingId = Number(useParams().bookingId);
  const [inspection, setInspection] = useState<PhotoHealthInspectionOut | null>(
    null
  );
  const inspectionRef = useRef<PhotoHealthInspectionOut | null>(null);
  const [booking, setBooking] = useState<Awaited<
    ReturnType<typeof getGroomerBookingDetail>
  > | null>(null);
  const [arrival, setArrival] = useState<Awaited<
    ReturnType<typeof getCheckInObservation>
  > | null>(null);
  const [currentNote, setCurrentNote] = useState("");
  const [handoverNote, setHandoverNote] = useState("");
  const [overallProfessionalImpression, setOverallProfessionalImpression] =
    useState<PhotoHealthInspectionOut["overall_professional_impression"]>("");
  const [step6Phase, setStep6Phase] =
    useState<PhotoHealthInspectionOut["step6_phase"]>("impression");
  const [observationTags, setObservationTags] = useState<string[]>([]);
  const [reviewQueue, setReviewQueue] = useState<number[]>([]);
  const [photoUploadStates, setPhotoUploadStates] = useState<
    Record<number, InspectionPhotoUploadState>
  >({});
  const localPhotoUrlsRef = useRef<
    Record<number, { previewUrl: string; originalUrl: string }>
  >({});
  const [reviewPanelSnap, setReviewPanelSnap] = useState<
    "collapsed" | "default" | "expanded"
  >("default");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [failedFields, setFailedFields] = useState<string[]>([]);
  const [draft, setDraft] = useState<PhotoHealthReportDraftOut | null>(null);
  const [showOverview, setShowOverview] = useState(false);
  const [showIncompleteReportDialog, setShowIncompleteReportDialog] =
    useState(false);
  const openFilePicker = (input: HTMLInputElement | null) => {
    if (!input || input.disabled) return;
    input.click();
  };
  const inspectionStatus = inspection?.status;
  const petId = getPetCacheId(booking?.pet_snapshot) ?? bookingId;
  const localDraftKey = Number.isFinite(petId)
    ? inspectionDraftKey(bookingId, petId as number)
    : null;

  useEffect(() => {
    const localPhotoUrls = localPhotoUrlsRef.current;
    return () => {
      Object.values(localPhotoUrls).forEach(
        ({ previewUrl, originalUrl }) => {
          new Set([previewUrl, originalUrl]).forEach((url) =>
            URL.revokeObjectURL(url)
          );
        }
      );
    };
  }, []);

  const persistLocalDraft = (
    nextInspection: PhotoHealthInspectionOut,
    overrides: Partial<InspectionLocalDraft> = {}
  ) => {
    if (!localDraftKey || nextInspection.status !== "draft") return;
    const nextDraft: InspectionLocalDraft = {
      currentStep: nextInspection.current_step,
      currentNote,
      handoverNote,
      overallProfessionalImpression,
      step6Phase,
      observationTags,
      photos: nextInspection.photos.map(
        ({ id, classification, finding_hints, description, confirmed }) => ({
          id,
          classification,
          finding_hints,
          description,
          confirmed,
        })
      ),
      lastReviewPhotoId: reviewQueue[0] ?? null,
      panelSnap: reviewPanelSnap,
    };
    window.localStorage.setItem(
      localDraftKey,
      JSON.stringify({ ...nextDraft, ...overrides })
    );
  };

  useEffect(() => {
    inspectionRef.current = inspection;
  }, [inspection]);

  useEffect(() => {
    if (!Number.isFinite(bookingId)) return;
    Promise.all([
      getGroomerBookingDetail(bookingId),
      getCheckInObservation(bookingId),
      getPhotoHealthInspection(bookingId)
        .then((lookup) => lookup.inspection)
        .catch(() => null),
    ])
      .then(([bookingData, arrivalData, inspectionData]) => {
        setBooking(bookingData);
        setArrival(arrivalData);
        let restoredInspection = inspectionData;
        if (inspectionData?.status === "draft") {
          try {
            const raw = window.localStorage.getItem(
              inspectionDraftKey(
                bookingId,
                getPetCacheId(bookingData.pet_snapshot) ?? bookingId
              )
            );
            if (raw) {
              const localDraft = JSON.parse(raw) as InspectionLocalDraft;
              restoredInspection = restoreLocalDraft(
                inspectionData,
                localDraft
              );
              setReviewPanelSnap(localDraft.panelSnap ?? "default");
            }
          } catch {
            // Ignore malformed or unavailable local storage and continue with server state.
          }
        }
        setInspection(restoredInspection);
        if (inspectionData) {
          setCurrentNote(
            restoredInspection?.current_note ?? inspectionData.current_note
          );
          setHandoverNote(
            restoredInspection?.handover_note ?? inspectionData.handover_note
          );
          setOverallProfessionalImpression(
            restoredInspection?.overall_professional_impression ??
              inspectionData.overall_professional_impression
          );
          setStep6Phase(
            normalizeStep6Phase(
              restoredInspection?.step6_phase ?? inspectionData.step6_phase
            )
          );
          setObservationTags(
            restoredInspection?.observation_tags ??
              inspectionData.observation_tags
          );

        }
      })
      .finally(() => setLoading(false));
  }, [bookingId]);

  useEffect(() => {
    if (!localDraftKey || !inspection || inspection.status !== "draft") return;
    const draft: InspectionLocalDraft = {
      currentStep: inspection.current_step,
      currentNote,
      handoverNote,
      overallProfessionalImpression,
      step6Phase,
      observationTags,
      photos: inspection.photos.map(
        ({ id, classification, finding_hints, description, confirmed }) => ({
          id,
          classification,
          finding_hints,
          description,
          confirmed,
        })
      ),
      lastReviewPhotoId: reviewQueue[0] ?? null,
      panelSnap: reviewPanelSnap,
    };
    window.localStorage.setItem(localDraftKey, JSON.stringify(draft));
  }, [
    currentNote,
    handoverNote,
    inspection,
    localDraftKey,
    observationTags,
    overallProfessionalImpression,
    reviewPanelSnap,
    reviewQueue,
    step6Phase,
  ]);

  useEffect(() => {
    if (!inspectionStatus || !["submitted", "analyzing", "analysis_failed", "review", "published"].includes(inspectionStatus)) return;
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;
    const review = inspectionStatus === "review" || inspectionStatus === "published";
    if (!review) setSubmitting(true);
    const poll = async () => {
      try {
        if (review) {
          const report = inspectionStatus === "published"
            ? await getPublishedPhotoHealthReport(bookingId)
            : await getPhotoHealthReportDraft(bookingId);
          if (cancelled) return;
          if (!report.published && report.pdf_generation_status === "succeeded") {
            const published = await getPublishedPhotoHealthReport(bookingId);
            if (!cancelled) setDraft(published);
            return;
          }
          setDraft(report);
          if (!["retry", "running"].includes(report.pdf_generation_status ?? "")) return;
        } else {
          const analysis = await getPhotoHealthAnalysis(bookingId);
          if (cancelled) return;
          if (analysis.review_ready) {
            setInspection((current) => current ? { ...current, status: "review" } : current);
            setSubmitting(false);
            return;
          }
          if (analysis.status === "failed") {
            const fields = Object.keys(analysis.area_errors);
            setFailedFields(fields.length ? fields : ["analysis"]);
            setSubmitting(false);
            return;
          }
        }
        failures = 0;
      } catch {
        if (cancelled) return;
        if (++failures >= 3) {
          setLoadFailed(true);
          setSubmitting(false);
          return;
        }
      }
      timer = window.setTimeout(poll, 2000);
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bookingId, inspectionStatus, refreshCount]);

  const step = inspection?.current_step ?? 0;
  const stepConfig = step >= 1 && step <= 5 ? INSPECTION_STEPS[step] : null;
  const breadcrumbLabel =
    step >= 1 && step <= 5 && stepConfig
      ? `Step ${step} of 6 - ${stepConfig.title}`
      : "Step 6 of 6 - Summary & notes";
  const nextStepLabel =
    step >= 1 && step <= 5
      ? `Next: ${(() => {
          const title = (INSPECTION_STEPS[step + 1]?.title ?? "Note").replace(
            /\s*\(Optional\)$/,
            ""
          );
          return title.toLowerCase().endsWith("inspection")
            ? title
            : `${title} inspection`;
        })()}`
      : "Next";
  const activeReviewPhoto = useMemo(
    () =>
      inspection?.photos.find((photo) => photo.id === reviewQueue[0]) ?? null,
    [inspection?.photos, reviewQueue]
  );
  const activeReviewConfig =
    stepConfig?.areas.find((area) => area.area === activeReviewPhoto?.area) ??
    Object.values(INSPECTION_STEPS)
      .flatMap((item) => item.areas)
      .find((area) => area.area === activeReviewPhoto?.area) ??
    null;
  const isPairedInspection = step === 2 || step === 4;
  const pairedAreas = useMemo(
    () => isPairedInspection ? (stepConfig?.areas ?? []) : [],
    [isPairedInspection, stepConfig]
  );
  const pairedAreaName = step === 2 ? "Ear" : "Eye";
  const currentStepHasContent = useMemo(() => {
    if (!inspection || inspection.status !== "draft") return false;
    if (step >= 1 && step <= 5) {
      const areas =
        INSPECTION_STEPS[step]?.areas.map((area) => area.area) ?? [];
      return inspection.photos.some((photo) => areas.includes(photo.area));
    }
    return Boolean(
      overallProfessionalImpression ||
        currentNote.trim() ||
        handoverNote.trim() ||
        observationTags.length
    );
  }, [
    currentNote,
    handoverNote,
    inspection,
    observationTags.length,
    overallProfessionalImpression,
    step,
  ]);
  const handleDashboardClick = () => {
    if (currentStepHasContent) setShowIncompleteReportDialog(true);
    else navigate("/groomer/dashboard");
  };
  const closeIncompleteReportDialog = () =>
    setShowIncompleteReportDialog(false);
  const leaveIncompleteReport = () => {
    setShowIncompleteReportDialog(false);
    navigate("/groomer/dashboard");
  };
  const dashboardDialog = (
    <IncompleteHealthReportDialog
      open={showIncompleteReportDialog}
      onKeepEditing={closeIncompleteReportDialog}
      onLeave={leaveIncompleteReport}
    />
  );
  const dashboardAction = currentStepHasContent
    ? handleDashboardClick
    : undefined;
  const activeAreaPhotos = useMemo(
    () => {
      const photos = isPairedInspection
        ? (inspection?.photos.filter((photo) =>
            pairedAreas.some((area) => area.area === photo.area)
          ) ?? [])
        : (inspection?.photos.filter(
            (photo) => photo.area === activeReviewPhoto?.area
          ) ?? []);
      return photos.map((photo) => ({
        ...photo,
        url:
          localPhotoUrlsRef.current[photo.id]?.originalUrl ?? photo.url,
      }));
    },
    [
      activeReviewPhoto?.area,
      inspection?.photos,
      isPairedInspection,
      pairedAreas,
    ]
  );
  const pairedInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const renderPhotoUploadState = (photo: InspectionPhotoOut) => {
    const uploadState = photoUploadStates[photo.id];
    if (!uploadState) return null;
    if (uploadState.status === "error") {
      return (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[14px] bg-[rgba(190,18,60,0.22)]">
          <span className="rounded-full bg-white/90 px-2 py-1 font-comfortaa text-[10px] font-bold text-[#BE123C]">
            {uploadState.errorOperation === "delete"
              ? tx("Remove failed")
              : tx("Upload failed")}
          </span>
        </div>
      );
    }
    return (
      <>
        <div className="pointer-events-none absolute inset-0 z-10 rounded-[14px] bg-[rgba(0,0,0,0.2)] backdrop-blur-[2px]" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
          <p className="text-center font-comfortaa text-[11px] font-medium leading-4 text-white">
            {uploadState.status === "deleting" ? tx("Removing") : tx("Uploading")}
          </p>
          <div className="relative h-1 w-20 overflow-clip rounded-2xl border border-neutral-200 bg-white">
            <div
              className={`absolute top-0 h-1 rounded-2xl bg-green-500 ${uploadState.indeterminate ? "inspection-progress-indeterminate" : "left-0 transition-all duration-300"}`}
              style={
                uploadState.indeterminate
                  ? undefined
                  : { width: `${uploadState.progress}%` }
              }
            />
          </div>
        </div>
      </>
    );
  };

  const begin = async () => {
    if (inspection) {
      setShowOverview(false);
      return;
    }
    setSaving(true);
    try {
      const data = await startPhotoHealthInspection(bookingId);
      setInspection(data);
      setCurrentNote(data.current_note);
      setHandoverNote(data.handover_note);
      setOverallProfessionalImpression(data.overall_professional_impression);
      setStep6Phase(normalizeStep6Phase(data.step6_phase));
      setObservationTags(data.observation_tags);
    } finally {
      setSaving(false);
    }
  };

  const goToPreviousStep = () => {
    const latestInspection = inspectionRef.current ?? inspection;
    if (!latestInspection) return;
    if (step === 6 && step6Phase === "notes") {
      const nextInspection = {
        ...latestInspection,
        step6_phase: "impression" as const,
      };
      setStep6Phase("impression");
      inspectionRef.current = nextInspection;
      setInspection(nextInspection);
      persistLocalDraft(nextInspection, { step6Phase: "impression" });
      setErrors({});
      return;
    }
    const previousStep = step === 1 ? 1 : step - 1;
    if (step === 1) setShowOverview(true);
    else {
      const nextInspection = {
        ...latestInspection,
        current_step: previousStep,
      };
      inspectionRef.current = nextInspection;
      setInspection(nextInspection);
      persistLocalDraft(nextInspection, { currentStep: previousStep });
    }
    setErrors({});
  };

  const upload = async (area: InspectionArea, files: File[]) => {
    setErrors((current) => ({ ...current, [area]: "" }));
    let compressionQueue = Promise.resolve();

    await Promise.all(
      files.map(async (originalFile) => {
        const tempId = createTemporaryPhotoId();
        const originalUrl = URL.createObjectURL(originalFile);
        localPhotoUrlsRef.current[tempId] = {
          previewUrl: originalUrl,
          originalUrl,
        };
        const placeholderPhoto: InspectionPhotoOut = {
          id: tempId,
          area,
          url: originalUrl,
          original_filename: originalFile.name,
          normalized_mime_type: originalFile.type || "image/jpeg",
          classification: "normal",
          finding_hints: [],
          description: "",
          confirmed: false,
        };
        setInspection((current) =>
          current
            ? { ...current, photos: [...current.photos, placeholderPhoto] }
            : current
        );
        setPhotoUploadStates((current) => ({
          ...current,
          [tempId]: { status: "uploading", phase: "compressing", progress: 0 },
        }));

        const compressionTask = compressionQueue.then(async () => {
          const updateCompressionProgress = (progress: number) =>
            setPhotoUploadStates((current) => ({
              ...current,
              [tempId]: {
                status: "uploading",
                phase: "compressing",
                progress,
              },
            }));
          const previewFile = await createInspectionImagePreview(
            originalFile,
            updateCompressionProgress
          );
          const previewUrl = URL.createObjectURL(previewFile);
          localPhotoUrlsRef.current[tempId].previewUrl = previewUrl;
          setInspection((current) =>
            current
              ? {
                  ...current,
                  photos: current.photos.map((photo) =>
                    photo.id === tempId ? { ...photo, url: previewUrl } : photo
                  ),
                }
              : current
          );
          const uploadFile = await compressInspectionImage(
            originalFile,
            updateCompressionProgress
          );
          return { previewUrl, uploadFile };
        });
        compressionQueue = compressionTask.then(
          () => undefined,
          () => undefined
        );

        let file: File;
        let previewUrl: string;
        try {
          const prepared = await compressionTask;
          file = prepared.uploadFile;
          previewUrl = prepared.previewUrl;
        } catch {
          setPhotoUploadStates((current) => ({
            ...current,
            [tempId]: { status: "error", phase: "compressing", progress: 0 },
          }));
          setErrors((current) => ({
            ...current,
            [area]:
              "Some photos could not be prepared. Please try a smaller image.",
          }));
          return;
        }

        setPhotoUploadStates((current) => ({
          ...current,
          [tempId]: { status: "uploading", phase: "uploading", progress: 0 },
        }));

        try {
          const requestId =
            globalThis.crypto?.randomUUID?.() ??
            `${Date.now()}-${file.name}-${file.lastModified}`;
          const uploaded = await uploadInspectionPhoto(
            bookingId,
            area,
            file,
            requestId,
            (progress) =>
              setPhotoUploadStates((current) => ({
                ...current,
                [tempId]: { status: "uploading", progress },
              }))
          );
          // The upload response is authoritative. Replace the temporary
          // preview and clear the upload state immediately; image loading is
          // only a display concern and must not keep the photo uploading.
          setInspection((current) => {
            if (!current) return current;
            const nextInspection = {
              ...current,
              photos: current.photos.map((photo) =>
                photo.id === tempId
                  ? { ...uploaded, classification: "normal" as const, url: previewUrl }
                  : photo
              ),
            };
            inspectionRef.current = nextInspection;
            return nextInspection;
          });
          localPhotoUrlsRef.current[uploaded.id] =
            localPhotoUrlsRef.current[tempId];
          delete localPhotoUrlsRef.current[tempId];
          setPhotoUploadStates((current) => {
            const next = { ...current };
            delete next[tempId];
            return next;
          });
          setReviewQueue((current) => [
            uploaded.id,
            ...current.filter((id) => id !== tempId && id !== uploaded.id),
          ]);
        } catch {
          setPhotoUploadStates((current) => ({
            ...current,
            [tempId]: { status: "error", progress: 0 },
          }));
          setErrors((current) => ({
            ...current,
            [area]: "Some photos failed to upload. Accepted photos were kept.",
          }));
        }
      })
    );
  };

  const confirmPhoto = async (
    photoId: number,
    classification: InspectionPhotoClassification,
    findingHints: string[],
    description: string
  ) => {
    const current = inspectionRef.current;
    if (!current) return false;
    const photo = current.photos.find((item) => item.id === photoId);
    if (!photo) return false;
    const normalizedHints = classification === "normal" ? [] : findingHints;
    try {
      if (photoId >= 0) {
        await updateInspectionPhoto(bookingId, photoId, {
          classification,
          finding_hints: normalizedHints,
          description,
        });
      }
    } catch {
      setErrors((currentErrors) => ({
        ...currentErrors,
        [photo.area]: "Could not confirm this photo. Please try again.",
      }));
      return false;
    }
    const latestInspection = inspectionRef.current;
    if (!latestInspection || latestInspection.id !== current.id) return false;
    const nextInspection = {
      ...latestInspection,
      photos: latestInspection.photos.map((latestPhoto) =>
        latestPhoto.id === photoId
          ? {
              ...latestPhoto,
              classification,
              finding_hints: normalizedHints,
              description:
                latestPhoto.description === photo.description
                  ? description
                  : latestPhoto.description,
              confirmed: true,
            }
          : latestPhoto
      ),
    };
    inspectionRef.current = nextInspection;
    setInspection(nextInspection);
    persistLocalDraft(nextInspection);
    return true;
  };

  const updatePhotoDescription = (photoId: number, description: string) => {
    const current = inspectionRef.current;
    if (!current) return;
    const nextInspection = {
      ...current,
      photos: current.photos.map((photo) =>
        photo.id === photoId ? { ...photo, description } : photo
      ),
    };
    inspectionRef.current = nextInspection;
    setInspection(nextInspection);
    persistLocalDraft(nextInspection);
  };

  const removePhoto = async (photo: InspectionPhotoOut) => {
    const revokeLocalPhotoUrls = (photoId: number) => {
      const localUrls = localPhotoUrlsRef.current[photoId];
      if (!localUrls) return;
      new Set([localUrls.previewUrl, localUrls.originalUrl]).forEach((url) =>
        URL.revokeObjectURL(url)
      );
      delete localPhotoUrlsRef.current[photoId];
    };
    if (photo.id < 0) {
      revokeLocalPhotoUrls(photo.id);
      setInspection((current) =>
        current
          ? {
              ...current,
              photos: current.photos.filter((item) => item.id !== photo.id),
            }
          : current
      );
      setPhotoUploadStates((current) => {
        const next = { ...current };
        delete next[photo.id];
        return next;
      });
      return;
    }
    setPhotoUploadStates((current) => ({
      ...current,
      [photo.id]: { status: "deleting", indeterminate: true, progress: 0 },
    }));
    try {
      await deleteInspectionPhoto(bookingId, photo.id);
      revokeLocalPhotoUrls(photo.id);
      setInspection((current) =>
        current
          ? {
              ...current,
              photos: current.photos.filter((item) => item.id !== photo.id),
            }
          : current
      );
      setPhotoUploadStates((current) => {
        const next = { ...current };
        delete next[photo.id];
        return next;
      });
    } catch {
      setPhotoUploadStates((current) => ({
        ...current,
        [photo.id]: {
          status: "error",
          errorOperation: "delete",
          progress: 0,
        },
      }));
      setErrors((current) => ({
        ...current,
        [photo.area]: "Could not remove this photo. Please try again.",
      }));
    }
  };

  const saveStep = async (nextStep: number) => {
    const currentInspection = inspectionRef.current ?? inspection;
    if (!currentInspection) return;
    let latestInspection: PhotoHealthInspectionOut = currentInspection;
    if (stepConfig) {
      const minimumPhotos = 1;
      const missing = stepConfig.areas.filter(
        (area) =>
          latestInspection.photos.filter((photo) => photo.area === area.area)
            .length < minimumPhotos
      );
      if (missing.length > 0) {
        setErrors((current) => ({
          ...current,
          page: `Confirm at least ${minimumPhotos} photo${minimumPhotos === 1 ? "" : "s"} for ${missing.map((item) => item.label).join(", ")}.`,
        }));
        return;
      }
      const missingDescription = latestInspection.photos.find(
        (photo) =>
          stepConfig.areas.some((area) => area.area === photo.area) &&
          photo.classification === "ai_scan" &&
          !photo.description?.trim()
      );
      if (missingDescription) {
        setErrors((current) => ({
          ...current,
          page: "Add a description for every AI Scan photo before continuing.",
        }));
        return;
      }
      const nextPhotos = latestInspection.photos.map((photo) => {
        if (!stepConfig.areas.some((area) => area.area === photo.area)) {
          return photo;
        }
        return {
          ...photo,
          description:
            photo.classification === "ai_scan"
              ? (photo.description?.trim() ?? "")
              : "",
        };
      });
      const descriptionsChanged = nextPhotos.filter(
        (photo, index) =>
          photo.description !== latestInspection.photos[index].description
      );
      if (descriptionsChanged.length > 0) {
        try {
          await Promise.all(
            descriptionsChanged
              .filter((photo) => photo.id >= 0)
              .map((photo) =>
                updateInspectionPhoto(bookingId, photo.id, {
                  classification: photo.classification ?? "normal",
                  finding_hints: photo.finding_hints,
                  description: photo.description ?? "",
                })
              )
          );
        } catch {
          setErrors((current) => ({
            ...current,
            page: "Could not save photo descriptions. Please try again.",
          }));
          return;
        }
        latestInspection = { ...latestInspection, photos: nextPhotos };
        inspectionRef.current = latestInspection;
        setInspection(latestInspection);
        persistLocalDraft(latestInspection);
      }
    }
    const nextPhase = nextStep === 6 ? "impression" : step6Phase;
    const nextInspection = {
      ...latestInspection,
      current_step: nextStep,
      step6_phase: nextPhase,
    };
    inspectionRef.current = nextInspection;
    setInspection(nextInspection);
    setStep6Phase(nextPhase);
    persistLocalDraft(nextInspection, {
      currentStep: nextStep,
      step6Phase: nextPhase,
    });
    setErrors({});
  };

  const continueToNotes = () => {
    const latestInspection = inspectionRef.current ?? inspection;
    if (!latestInspection || !overallProfessionalImpression) return;
    const nextInspection = {
      ...latestInspection,
      current_step: 6,
      step6_phase: "notes" as const,
    };
    inspectionRef.current = nextInspection;
    setInspection(nextInspection);
    setStep6Phase("notes");
    persistLocalDraft(nextInspection, {
      currentStep: 6,
      step6Phase: "notes",
      overallProfessionalImpression,
    });
    setErrors({});
  };

  const submit = async () => {
    const latestInspection = inspectionRef.current ?? inspection;
    if (!latestInspection) return;
    if (!currentNote.trim()) {
      setErrors((current) => ({
        ...current,
        page: "Groomer Note is required before generating the report.",
      }));
      return;
    }
    setSubmitting(true);
    try {
      await submitPhotoHealthInspection(bookingId, {
        photos: latestInspection.photos.map((photo) => ({
          id: photo.id,
          classification: photo.classification ?? "normal",
          finding_hints:
            photo.classification === "ai_scan" ? photo.finding_hints : [],
          description:
            photo.classification === "ai_scan" ? (photo.description ?? "") : "",
        })),
        observation_tags: observationTags,
        current_note: currentNote,
        handover_note: handoverNote,
        overall_professional_impression: overallProfessionalImpression,
      });
      if (localDraftKey) window.localStorage.removeItem(localDraftKey);
      setFailedFields([]);
      setInspection((current) =>
        current ? { ...current, status: "analyzing", locked: true } : current
      );
    } catch (error) {
      const validationFailed =
        error instanceof HttpError && error.status === 422;
      setErrors((current) => ({
        ...current,
        page: validationFailed
          ? "Please correct the missing or invalid inspection details before generating the report."
          : "Unable to submit this inspection. Your changes were not saved. Please try again.",
      }));
      setSubmitting(false);
    }
  };

  if (loading)
    return (
      <ReportPageShell
        breadcrumbLabel="Fill health report"
        onDashboardClick={dashboardAction}
        dashboardDialog={dashboardDialog}
      >
        <PageLoadingCard label={tx("Loading health report...")} />
      </ReportPageShell>
    );

  if (loadFailed) {
    return (
      <ReportPageShell breadcrumbLabel="Health report" onDashboardClick={dashboardAction} dashboardDialog={dashboardDialog}>
        <p role="alert" className="my-5 text-white">{tx("Could not load the report status.")}</p>
        <OrangeButton onClick={() => {
          setLoadFailed(false);
          setRefreshCount((count) => count + 1);
        }}>{tx("Reload report")}</OrangeButton>
      </ReportPageShell>
    );
  }

  if (failedFields.length) {
    return (
      <ReportPageShell breadcrumbLabel="Complete health report" onDashboardClick={dashboardAction} dashboardDialog={dashboardDialog}>
        <AnalysisRecovery fields={failedFields} onResume={async (manual) => {
          if (manual) await completeManualAnalysis(bookingId, manual);
          else await retryPhotoHealthAnalysis(bookingId);
          setFailedFields([]);
          setRefreshCount((count) => count + 1);
          setSubmitting(true);
          setInspection((current) => current ? { ...current, status: "analyzing" } : current);
        }} />
      </ReportPageShell>
    );
  }

  if (submitting || (!draft && (inspectionStatus === "review" || inspectionStatus === "published"))) return <ReportGenerationLoadingScreen />;

  if (draft) {
    return (
      <ReportPageShell
        breadcrumbLabel={
          draft.published ? "View health report" : "Review health report"
        }
        onDashboardClick={dashboardAction}
        dashboardDialog={dashboardDialog}
      >
        <PhotoHealthReportReview
          draft={draft}
          booking={booking}
          readOnly={Boolean(draft.published)}
          onSaveInsights={async (value) => {
            const updated = await updatePhotoHealthReportInsights(
              bookingId,
              value
            );
            setDraft(updated);
          }}
          onViewPdf={async (signal) => {
            if (!draft.pdf_url) throw new Error("Published PDF is unavailable");
            return fetchAuthenticatedBlob(draft.pdf_url, signal);
          }}
          onPublish={async () => {
            const result = await publishPhotoHealthReport(bookingId);
            if (result.status === "preparing") {
              toast.info(tx("Generating PDF. Please wait..."));
              setDraft({ ...draft, pdf_generation_status: "retry" });
              setRefreshCount((count) => count + 1);
              return;
            }
            toast.success(
              tx("Health report published")
            );
            navigate("/groomer/dashboard");
          }}
        />
      </ReportPageShell>
    );
  }

  if (!inspection || showOverview) {
    return (
      <ReportPageShell
        breadcrumbLabel="Fill health report"
        onDashboardClick={dashboardAction}
        dashboardDialog={dashboardDialog}
      >
        <div className="mt-6">
          <PhotoHealthOverview
            booking={booking}
            arrival={arrival}
            saving={saving}
            startLabel={
              inspection
                ? "Continue AI photo health inspection"
                : "Start AI photo health inspection"
            }
            onStart={() => void begin()}
          />
        </div>
      </ReportPageShell>
    );
  }

  return (
    <ReportPageShell
      breadcrumbLabel={breadcrumbLabel}
      onDashboardClick={dashboardAction}
      dashboardDialog={dashboardDialog}
    >
      {step <= 5 && stepConfig ? (
        <>
          {isPairedInspection ? (
            <section className="rounded-xl bg-white pb-[14px] pl-[13.995px] pr-[13.995px] pt-[13.995px] shadow-[0px_8px_6px_0px_rgba(0,0,0,0.1)]">
              <div className="flex flex-col gap-3">
                <p className="text-[0px] leading-[0] font-comfortaa font-semibold text-[#4A3C2A]">
                  <span className="block text-[16px] leading-[28px]">
                    {pairedAreaName}{" " + tx("- After grooming photos")}
                  </span>
                  <span className="block font-comfortaa text-[12px] font-normal leading-[16px]">
                    {tx("Add at least 2 photos of each")}{" "}
                    {pairedAreaName.toLowerCase()}{" " + tx("for AI health inspection")}
                  </span>
                </p>
                <div className="flex flex-col gap-2">
                  {pairedAreas.map((area) => {
                    const areaPhotos = inspection.photos.filter(
                      (photo) => photo.area === area.area
                    );
                    return (
                      <div key={area.area} role="group" aria-label={area.label}>
                        <p className="font-comfortaa text-[14px] leading-[22.75px] text-[#4A3C2A]">
                          {tx(area.label)}
                        </p>
                        <div className="rounded-[16px] border border-[#633479] bg-[#FAFAFA] p-4 shadow-[0px_4px_5px_0px_rgba(0,0,0,0.15)]">
                          <div className="grid w-full grid-cols-2 gap-x-1 gap-y-6 overflow-visible">
                            {areaPhotos.map((photo) => (
                              <div
                                key={photo.id}
                                className="relative h-[84px] min-w-0 overflow-visible rounded-[14px] border border-[#D4C9E0]"
                              >
                                <button
                                  type="button"
                                  className="absolute inset-0 cursor-pointer overflow-hidden rounded-[14px]"
                                  onClick={() => setReviewQueue([photo.id])}
                                >
                                  <LoadingImage
                                    src={photo.url}
                                    alt={photo.original_filename}
                                    className="size-full object-cover object-center"
                                  />
                                </button>
                                {renderPhotoUploadState(photo)}
                                {photo.classification === "ai_scan" ? (
                                  <span className="pointer-events-none absolute bottom-[-8px] left-[12px] z-30 rounded-full border border-[#F1C9CC] bg-[#FFF6F6] px-3 py-1 font-comfortaa text-xs text-[#B23A48] shadow-sm">
                                    {tx("AI Scan")}
                                  </span>
                                ) : null}
                                <button
                                  type="button"
                                  aria-label={tx("Remove {0}", photo.original_filename)}
                                  className="absolute right-[-4px] top-[-4px] z-20 flex size-[20px] cursor-pointer items-center justify-center rounded-[8px] border border-[#4c4c4c] bg-neutral-100 shadow-[0px_2px_4px_0px_rgba(0,0,0,0.1)]"
                                  disabled={
                                    photoUploadStates[photo.id]?.status ===
                                    "deleting"
                                  }
                                  onClick={() => void removePhoto(photo)}
                                >
                                  <span className="relative flex size-[10px] items-center justify-center">
                                    <span className="absolute h-[1.5px] w-full rotate-45 bg-[#4c4c4c]" />
                                    <span className="absolute h-[1.5px] w-full rotate-[-45deg] bg-[#4c4c4c]" />
                                  </span>
                                </button>
                              </div>
                            ))}
                            <div
                              className={`relative flex h-[84px] min-w-0 ${areaPhotos.length === 0 ? "col-span-2" : ""}`}
                            >
                              <button
                                type="button"
                                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-[1.451px] border-dashed border-[#D4C9E0] bg-white shadow-[0px_1px_2.5px_0px_rgba(0,0,0,0.05)]"
                                onClick={() =>
                                  openFilePicker(
                                    pairedInputRefs.current[area.area]
                                  )
                                }
                                aria-label={tx("Upload {0}", area.label)}
                              >
                                <div className="flex h-[29px] w-[28px] items-center justify-center rounded-full bg-[#F0EBF7]">
                                  <Icon
                                    name="add-inspection"
                                    className="size-[28px]"
                                  />
                                </div>
                                <span className="font-comfortaa text-[12px] font-medium leading-[18px] text-[#633479]">
                                  {tx(area.label)}
                                </span>
                              </button>
                              <input
                                ref={(element) => {
                                  pairedInputRefs.current[area.area] = element;
                                }}
                                type="file"
                                accept="image/jpeg,image/jpg,image/png,image/heic,image/heif"
                                multiple
                                className="hidden"
                                onChange={(event) => {
                                  const selected = Array.from(
                                    event.currentTarget.files ?? []
                                  );
                                  if (selected.length > 0)
                                    void upload(area.area, selected);
                                  event.currentTarget.value = "";
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-5">
              {stepConfig.areas.map((area) => (
                <InspectionAreaSection
                  key={area.area}
                  config={area}
                  photos={inspection.photos.filter(
                    (photo) => photo.area === area.area
                  )}
                  disabled={inspection.locked || saving}
                  error={errors[area.area]}
                  onFilesSelected={(files) => void upload(area.area, files)}
                  uploadStates={photoUploadStates}
                  onRemove={(photo) => void removePhoto(photo)}
                  onOpen={(photo) => setReviewQueue([photo.id])}
                />
              ))}
            </div>
          )}
          {errors.page ? (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-red-700"
            >
              {errors.page}
            </p>
          ) : null}
          <InspectionStepActions
            disabled={saving}
            nextLabel={
              step === 5 ? "Add Notes & Generate Report" : nextStepLabel
            }
            onPrevious={goToPreviousStep}
            onNext={() => void saveStep(step + 1)}
          />
        </>
      ) : (
        <>
          {step6Phase === "impression" ? (
            <section className="rounded-2xl bg-white p-6 shadow-lg">
              <h1 className="font-comfortaa text-[24px] font-semibold leading-8 text-[#4A3C2A]">
                {tx("Overall professional impression")}
              </h1>
              <p className="mt-2 font-comfortaa text-[14px] leading-5 text-[#4A3C2A]">
                {tx("Guide the AI! Select your overall professional impression to ensure the most accurate report.")}
              </p>
              <div className="mt-6 grid gap-3">
                {[
                  ["grade_a", "Grade A: Optimal", "Healthy & stable. Routine grooming only."],
                  ["grade_b", "Grade B: Minor Care", "Mild issues. Can be improved with targeted grooming/diet."],
                  ["grade_c", "Grade C: Attention Needed", "Persistent symptoms. Vet checkup recommended."],
                  ["grade_d", "Grade D: High Risk", "Multiple anomalies. Urgent veterinary intervention advised."],
                ].map(([value, title, description]) => {
                  const selected = overallProfessionalImpression === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      className={`cursor-pointer rounded-xl border-2 p-4 text-left transition-colors ${selected ? "border-[#D99C2B] bg-[#FFF7E7]" : "border-[#D4C9E0] bg-white"}`}
                      onClick={() =>
                        setOverallProfessionalImpression(
                          value as PhotoHealthInspectionOut["overall_professional_impression"]
                        )
                      }
                    >
                      <span className="block font-comfortaa text-[15px] font-bold text-[#4A3C2A]">
                        {tx(title)}
                      </span>
                      <span className="mt-1 block font-comfortaa text-[12px] leading-[18px] text-[#6B625D]">
                        {tx(description)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
          <div className="space-y-5">
              <section className="rounded-[12px] bg-white px-[13.995px] pb-[14px] pt-[13.995px] shadow-[0px_8px_6px_0px_rgba(0,0,0,0.1)]">
                <div className="flex flex-col gap-3">
                  <h2 className="font-comfortaa text-[16px] font-semibold leading-[28px] text-[#4A3C2A]">
                    {tx("Note - After grooming")}
                    <span className="block text-[12px] font-normal leading-[16px]">
                      {tx("Add note to health report")}
                    </span>
                  </h2>
                  <div className="rounded-[14px] border-[1.47px] border-[#633479] bg-white p-[15.47px] shadow-[0px_1px_3px_0px_rgba(0,0,0,0.05)]">
                    <label
                      htmlFor="groomer-note"
                      className="block font-comfortaa text-[12px] font-bold uppercase leading-[18px] tracking-[0.96px] text-[#A89BBB]"
                    >
                      {tx("Groomer Note") + " "}<span className="text-red-600">*</span>
                    </label>
                    <Textarea
                      id="groomer-note"
                      value={currentNote}
                      onChange={(event) => setCurrentNote(event.target.value)}
                      placeholder={tx("Add a note for the health report")}
                      className="mt-[6px] h-[62px] resize-none border-0 bg-transparent p-0 font-comfortaa text-[13px] leading-[20.8px] text-[#5A4A6A] placeholder:text-[#A89BBB] focus-visible:ring-0"
                    />
                  </div>
                </div>
              </section>
              <section className="rounded-[12px] bg-[#E5A56E] px-[13.995px] pb-[14px] pt-[13.995px] shadow-[0px_8px_6px_0px_rgba(0,0,0,0.1)]">
                <div className="flex flex-col gap-3">
                  <h2 className="font-comfortaa text-[16px] font-semibold leading-[28px] text-[#4A3C2A]">
                    {tx("Special instruments or notes")}
                    <span className="block text-[12px] font-normal leading-[16px]">
                      {tx("Only visible to groomers, not visible to client")}
                    </span>
                  </h2>
                  <div className="rounded-[14px] border-[1.47px] border-[#633479] bg-white p-[15.47px] shadow-[0px_1px_3px_0px_rgba(0,0,0,0.05)]">
                    <label
                      htmlFor="partner-note"
                      className="block font-comfortaa text-[12px] font-bold uppercase leading-[18px] tracking-[0.96px] text-[#A89BBB]"
                    >
                      {tx("Note for your partner")}
                    </label>
                    <Textarea
                      id="partner-note"
                      value={handoverNote}
                      onChange={(event) => setHandoverNote(event.target.value)}
                      placeholder={tx("Add a note for your partner")}
                      className="mt-[6px] h-[62px] resize-none border-0 bg-transparent p-0 font-comfortaa text-[13px] leading-[20.8px] text-[#5A4A6A] placeholder:text-[#A89BBB] focus-visible:ring-0"
                    />
                  </div>
                </div>
              </section>
          </div>
          )}
          {errors.page ? (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-red-700"
            >
              {errors.page}
            </p>
          ) : null}
          <InspectionStepActions
            disabled={
              saving || submitting || inspection.locked
            }
            previousDisabled={inspection.locked}
            nextDisabled={
              step6Phase === "impression" && !overallProfessionalImpression
            }
            nextLabel={
              step6Phase === "impression"
                ? "Add notes"
                : "All good! Generate Report"
            }
            previousLabel={
              step6Phase === "impression"
                ? "Previous: Posture"
                : "Previous: Summary"
            }
            onPrevious={goToPreviousStep}
            onNext={() =>
              step6Phase === "impression" ? continueToNotes() : void submit()
            }
          />
        </>
      )}

      <InspectionPhotoReview
        photos={activeAreaPhotos}
        activePhotoId={activeReviewPhoto?.id ?? null}
        config={activeReviewConfig}
        open={Boolean(activeReviewPhoto)}
        onActivePhotoChange={(photoId) => setReviewQueue([photoId])}
        onClose={() => {
          setReviewQueue([]);
        }}
        onChange={confirmPhoto}
        onDescriptionChange={updatePhotoDescription}
        onAddPhoto={(files) => {
          if (activeReviewPhoto) void upload(activeReviewPhoto.area, files);
        }}
        observationTags={observationTags}
        onObservationTagsChange={setObservationTags}
        initialPanelSnap={reviewPanelSnap}
        onPanelSnapChange={setReviewPanelSnap}
        petName={
          typeof booking?.pet_snapshot?.name === "string"
            ? booking.pet_snapshot.name
            : "Current pet"
        }
        petBreed={
          typeof booking?.pet_snapshot?.breed === "string"
            ? booking.pet_snapshot.breed
            : undefined
        }
      />
    </ReportPageShell>
  );
}

const fieldNames: Record<string, string> = {
  skin: "Skin", ear: "Ears", mouth: "Mouth", eye: "Eyes", mobility: "Posture",
  insights: "Grooming insights", recommendation: "Care recommendation",
};

function AnalysisRecovery({ fields, onResume }: {
  fields: string[];
  onResume: (manual?: ManualFindings) => Promise<void>;
}) {
  const tx = useSiteText();
  const [entries, setEntries] = useState<ManualFindings>({});
  const [busy, setBusy] = useState(false);
  const isArea = (key: string) => !["insights", "recommendation"].includes(key);
  const complete = fields.every((key) =>
    entries[key]?.description.trim() && (!isArea(key) || entries[key].status)
  );
  const resume = async (manual?: ManualFindings) => {
    setBusy(true);
    try {
      await onResume(manual);
    } catch {
      toast.error(tx("Could not resume the report. Please try again."));
      setBusy(false);
    }
  };
  return (
    <section className="mt-6 space-y-5 rounded-2xl bg-white p-6 text-[#421B53]">
      <h2 role="alert" className="text-xl font-bold">{tx("AI could not complete the report")}</h2>
      <p>{tx("Completed results are saved. Retry failed items or fill in every missing entry below.")}</p>
      <OrangeButton disabled={busy} onClick={() => void resume()}>{tx("Retry failed items")}</OrangeButton>
      {fields.every((key) => fieldNames[key]) && <>
        {fields.map((key) => (
          <fieldset key={key} disabled={busy} className="space-y-2">
            <legend className="font-bold">{tx(fieldNames[key])}</legend>
            {isArea(key) && (
              <select aria-label={fieldNames[key] + (" " + tx("status"))} className="rounded-lg border p-2"
                value={entries[key]?.status ?? ""}
                onChange={(event) => setEntries({ ...entries, [key]: {
                  description: entries[key]?.description ?? "",
                  status: event.target.value === "normal" ? "normal" : event.target.value === "attention_needed" ? "attention_needed" : undefined,
                } })}>
                <option value="">{tx("Choose a finding")}</option>
                <option value="normal">{tx("Normal")}</option>
                <option value="attention_needed">{tx("Needs attention")}</option>
              </select>
            )}
            <textarea aria-label={fieldNames[key]} className="block w-full rounded-lg border p-3"
              value={entries[key]?.description ?? ""}
              onChange={(event) => setEntries({ ...entries, [key]: {
                ...entries[key], description: event.target.value,
              } })} />
          </fieldset>
        ))}
        <OrangeButton disabled={busy || !complete} onClick={() => void resume(entries)}>{tx("Save manual entries")}</OrangeButton>
      </>}
    </section>
  );
}
