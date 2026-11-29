import { createMembershipCheckout, getPaymentSessionRedirectUrl, type MembershipPlanOut } from "@/lib/api";

export async function startMembershipCheckout(plans: MembershipPlanOut[]): Promise<void> {
  const plan = plans[0];
  if (!plan) throw new Error("No membership plans available. Please try again later.");
  const session = await createMembershipCheckout({ plan_id: plan.id });
  const url = getPaymentSessionRedirectUrl(session);
  if (!url) throw new Error("Unable to open payment checkout.");
  window.location.assign(url);
}
