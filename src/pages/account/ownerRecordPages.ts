import { getPetSpending, type CouponWalletOut, type PetSpendOut, type PetSpendingSummaryOut } from "@/lib/api";

class PageChanged extends Error {}

export function pageChanged(error: unknown): boolean {
  return error instanceof PageChanged || (
    !!error && typeof error === "object" && "status" in error && error.status === 409
  );
}

// Per mounted owner. Keep only the page identity, never a coupon code.
export class WalletPages {
  private pages = new Map<number, number[]>();
  version?: string;

  accept(page: number, response: CouponWalletOut) {
    const ids = response.items.map(item => item.id);
    const unique = new Set(ids);
    if (unique.size !== ids.length || (!ids.length && response.has_more))
      throw new Error("Incomplete coupon page");
    if (page === 0) {
      this.pages.clear();
      this.version = response.page_version;
    } else {
      if (!ids.length || !this.pages.has(0) || response.page_version !== this.version)
        throw new PageChanged();
      for (const [index, known] of this.pages) {
        if (index !== page && known.some(id => unique.has(id))) throw new PageChanged();
        if (index === page && (known.length !== ids.length || known.some((id, i) => id !== ids[i])))
          throw new PageChanged();
      }
    }
    this.pages.set(page, ids);
  }
}

const cents = (value: string | number) => Math.round(Number(value) * 100);
function totals(page: PetSpendingSummaryOut) {
  return JSON.stringify([
    page.total_count, cents(page.total_amount),
    page.category_totals.map(row => [row.category, row.count, cents(row.amount)]).sort(),
  ]);
}

function reconcile(first: PetSpendingSummaryOut, items: PetSpendOut[]) {
  const categories = new Map<string, { amount: number; count: number }>();
  let sum = 0;
  for (const row of items) {
    const group = categories.get(row.category) ?? { amount: 0, count: 0 };
    group.amount += cents(row.amount);
    group.count++;
    sum += cents(row.amount);
    categories.set(row.category, group);
  }
  if ((first.total_count !== undefined && items.length !== first.total_count) ||
    sum !== cents(first.total_amount) || categories.size !== first.category_totals.length)
    throw new PageChanged();
  for (const expected of first.category_totals) {
    const group = categories.get(expected.category);
    if (!group || group.amount !== cents(expected.amount) || group.count !== expected.count)
      throw new PageChanged();
    categories.delete(expected.category);
  }
}

async function readMonth(month: string, active: () => boolean) {
  const first = await getPetSpending({ month });
  if (!active()) return;
  const signature = totals(first);
  const items: PetSpendOut[] = [];
  const seen = new Set<number>();
  let page = first;
  while (active()) {
    if ((page.month !== undefined && page.month !== month) ||
        page.page_version !== first.page_version || totals(page) !== signature)
      throw new PageChanged();
    for (const item of page.items) {
      if (seen.has(item.id) || !item.spend_date.startsWith(month + "-")) throw new PageChanged();
      seen.add(item.id);
      items.push(item);
    }
    if (!page.has_more) {
      reconcile(first, items);
      return { first, items };
    }
    if (!page.items.length) throw new Error("Incomplete month");
    page = await getPetSpending({
      month, offset: items.length,
      ...(first.page_version ? { pageVersion: first.page_version } : {}),
    });
  }
}

// Retry a moving month only once. A network outage or persistent change needs user action.
export async function readSpendingMonth(month: string, active: () => boolean) {
  try {
    const result = await readMonth(month, active);
    return result && { ...result, refreshed: false };
  } catch (error) {
    if (!active()) return;
    if (!pageChanged(error)) throw error;
    const result = await readMonth(month, active);
    return result && { ...result, refreshed: true };
  }
}
