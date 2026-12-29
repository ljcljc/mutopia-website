import { type ComponentType, useCallback, useEffect, useRef } from "react";
import { useAuthStore } from "@/components/auth/authStore";
import { useSiteText } from "@/i18n/language";
import { useCompanionSession } from "./useCompanionSession";

export type HouseholdPageProps = {
  owner: string;
  canContinue: () => boolean;
  guardDraftError: (error: unknown) => boolean;
};

type Props = { path: string; label: string; page: ComponentType<HouseholdPageProps> };

export default function HouseholdSession(props: Props) {
  const tx = useSiteText();
  const owner = useAuthStore(state => state.userInfo?.id);
  if (!owner) return <p role="status">{tx("Checking your account…")}</p>;
  return <Session key={owner} {...props} owner={owner} />;
}

function Session({ owner, path, label, page: Page }: Props & { owner: string }) {
  const tx = useSiteText();
  const { status, canContinue, check, guardDraftError } = useCompanionSession(owner);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const current = useCallback(() => active.current && canContinue(), [canContinue]);
  const guard = useCallback((error: unknown) => active.current && guardDraftError(error), [guardDraftError]);

  if (status === "ended") return <section role="status" className="m-5 rounded-xl bg-[#F1F6EB] p-5 text-[#315B42]">
    <h1 className="font-bold">{tx("Your session changed")}</h1>
    <a className="mt-2 inline-block font-semibold underline" href={path}>{label}</a>
  </section>;
  return <>
    {status !== "ready" && <div role="status" className="m-5 rounded-xl bg-[#F1F6EB] p-5 text-[#315B42]">
      {status === "checking" ? tx("Checking your account…") : <>
        {tx("We couldn’t confirm your account. Your draft is hidden for privacy.")}
        <button className="ml-2 font-semibold underline" type="button" onClick={() => void check()}>{tx("Check again")}</button>
      </>}
    </div>}
    <div style={{ display: status === "ready" ? "contents" : "none" }}>
      <Page owner={owner} canContinue={current} guardDraftError={guard} />
    </div>
  </>;
}
