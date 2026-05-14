/**
 * Deal calculation logic for the in-app settlement tool.
 *
 * This version includes the case-study prototype slice:
 * explainable Vs-deal support plus reviewer-friendly trace output.
 *
 * This is the existing Greenroom settlement engine. It was built early in
 * the company's life, when most deals were flat guarantees. It currently
 * handles three deal paths end-to-end:
 *
 *   1. flat                 — $X guaranteed, optional sellout bonus
 *   2. percentage_of_gross  — X% of gross, no expense deductions, optional sellout bonus
 *   3. vs                   — guarantee vs % of net after fees/expenses, whichever greater
 *
 * For both, it reads `bonusesJson` and applies bonuses where it can — but
 * only the structured ones. Bonuses that exist only in `dealNotesFreetext`
 * are invisible to this engine.
 *
 * It still does NOT handle:
 *
 *   - percentage_of_net deals (with expense deductions)
 *   - door deals
 *   - recoups (those flow separately through the settlement record)
 *   - free-text-only bonuses without human confirmation
 *   - comps that count toward gross
 *
 * For unsupported deals, the tool returns { supported: false } and the UI
 * shows the "this deal type isn't yet supported" empty state. About 82% of
 * Greenroom's customers default to spreadsheets because of this.
 */

import type { Deal, Expense, TicketSale, Bonus } from "@/db/schema";

export type SettlementCalculation =
  | {
      supported: true;
      grossBoxOffice: number;
      netBoxOffice: number;
      totalExpenses: number;
      rawPassedThroughExpenses?: number;
      expenseCapApplied?: number | null;
      expensesExcludedByCap?: number;
      guaranteeAmount?: number | null;
      percentagePayout?: number;
      selectedArm?: "guarantee" | "percentage";
      effectivePercentage?: number;
      totalToArtist: number;
      steps: { label: string; value: number; note?: string }[];
      finalFormula: string;
      // Bonuses that were applied. Empty array if no bonuses on the deal,
      // or if no bonuses triggered.
      bonusesApplied: { label: string; amount: number; reason: string }[];
      // Bonuses that exist on the deal but didn't trigger (helpful context).
      bonusesNotTriggered: { label: string; amount: number; reason: string }[];
    }
  | {
      supported: false;
      reason: string;
      dealType: Deal["dealType"];
    };

interface CalcInput {
  deal: Deal;
  ticketSales: TicketSale[];
  expenses: Expense[];
  // Capacity is needed to evaluate sellout bonuses. Optional — if omitted,
  // sellout bonuses are reported as "can't determine".
  venueCapacity?: number;
  ticketsSold?: number;
}

export function parseBonuses(deal: Deal): Bonus[] {
  if (!deal.bonusesJson) return [];
  try {
    const parsed = JSON.parse(deal.bonusesJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function calculateSettlement(input: CalcInput): SettlementCalculation {
  const { deal, ticketSales, expenses, venueCapacity, ticketsSold } = input;

  const grossBoxOffice = ticketSales.reduce((sum, t) => sum + t.gross, 0);
  const totalFees = ticketSales.reduce((sum, t) => sum + t.fees, 0);
  const netBoxOffice = grossBoxOffice - totalFees;
  const rawPassedThroughExpenses = expenses
    .filter((e) => !e.absorbedByVenue)
    .reduce((sum, e) => sum + e.amount, 0);
  const totalExpenses =
    deal.expenseCap != null
      ? Math.min(rawPassedThroughExpenses, deal.expenseCap)
      : rawPassedThroughExpenses;
  const expensesExcludedByCap = rawPassedThroughExpenses - totalExpenses;

  const tickets =
    ticketsSold ?? ticketSales.reduce((sum, t) => sum + (t.qty ?? 0), 0);

  // ---------- flat guarantee ----------
  if (deal.dealType === "flat") {
    if (deal.guaranteeAmount == null) {
      return {
        supported: false,
        reason: "Flat deal is missing a guarantee amount.",
        dealType: deal.dealType,
      };
    }
    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      rawPassedThroughExpenses,
      totalToArtist: roundMoney(deal.guaranteeAmount + bonusResult.totalApplied),
      steps: [
        {
          label: "Flat guarantee",
          value: deal.guaranteeAmount,
          note: "No expense deductions. The guarantee is the floor.",
        },
        ...bonusResult.applied.map((b) => ({
          label: b.label,
          value: b.amount,
          note: b.reason,
        })),
      ],
      finalFormula: bonusResult.applied.length
        ? `flat ${deal.guaranteeAmount} + bonuses ${bonusResult.totalApplied} = ${roundMoney(deal.guaranteeAmount + bonusResult.totalApplied).toFixed(2)}`
        : `flat guarantee = ${deal.guaranteeAmount}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: bonusResult.notTriggered,
    };
  }

  // ---------- percentage of gross ----------
  if (deal.dealType === "percentage_of_gross") {
    if (deal.percentage == null) {
      return {
        supported: false,
        reason: "Percentage-of-gross deal is missing a percentage.",
        dealType: deal.dealType,
      };
    }
    const payout = roundMoney(grossBoxOffice * deal.percentage);
    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      rawPassedThroughExpenses,
      totalToArtist: roundMoney(payout + bonusResult.totalApplied),
      steps: [
        { label: "Gross box office", value: grossBoxOffice },
        {
          label: `× ${(deal.percentage * 100).toFixed(0)}%`,
          value: payout,
          note: "Percentage of gross — no expense deductions.",
        },
        ...bonusResult.applied.map((b) => ({
          label: b.label,
          value: b.amount,
          note: b.reason,
        })),
      ],
      finalFormula: bonusResult.applied.length
        ? `gross × ${deal.percentage} + bonuses = ${roundMoney(payout + bonusResult.totalApplied).toFixed(2)}`
        : `gross × ${deal.percentage} = ${payout.toFixed(2)}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: bonusResult.notTriggered,
    };
  }

  // ---------- vs deal: guarantee vs percentage of net ----------
  if (deal.dealType === "vs") {
    if (deal.guaranteeAmount == null || deal.percentage == null) {
      return {
        supported: false,
        reason: "Vs deal is missing a guarantee amount or percentage.",
        dealType: deal.dealType,
      };
    }

    const bonuses = parseBonuses(deal);
    const effectivePercentage = resolvePercentage(bonuses, deal.percentage, {
      tickets,
      capacity: venueCapacity,
    });
    const percentagePayout = roundMoney(
      (netBoxOffice - totalExpenses) * effectivePercentage,
    );
    const selectedArm =
      percentagePayout >= deal.guaranteeAmount ? "percentage" : "guarantee";
    const basePayout =
      selectedArm === "percentage" ? percentagePayout : deal.guaranteeAmount;
    const bonusResult = applyBonuses(
      bonuses.filter((b) => b.type !== "tier_ratchet"),
      {
        gross: grossBoxOffice,
        tickets,
        capacity: venueCapacity,
      },
    );
    const totalToArtist = roundMoney(basePayout + bonusResult.totalApplied);

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      rawPassedThroughExpenses,
      expenseCapApplied: deal.expenseCap,
      expensesExcludedByCap,
      guaranteeAmount: deal.guaranteeAmount,
      percentagePayout,
      selectedArm,
      effectivePercentage,
      totalToArtist,
      steps: [
        { label: "Gross box office", value: grossBoxOffice },
        {
          label: "Less ticketing fees",
          value: -totalFees,
          note: "Fees are deducted before calculating net.",
        },
        {
          label: "Net before expenses",
          value: netBoxOffice,
        },
        {
          label:
            deal.expenseCap != null
              ? `Less expenses, capped at ${deal.expenseCap.toLocaleString()}`
              : "Less passed-through expenses",
          value: -totalExpenses,
          note:
            expensesExcludedByCap > 0
              ? `${expensesExcludedByCap.toLocaleString()} in expenses stays with the venue because of the cap.`
              : "Only non-absorbed expenses are passed through.",
        },
        {
          label: `× ${(effectivePercentage * 100).toFixed(0)}% artist share`,
          value: percentagePayout,
          note:
            effectivePercentage !== deal.percentage
              ? `Tier ratchet changed the base ${(deal.percentage * 100).toFixed(0)}% share.`
              : "Percentage arm of the Vs deal.",
        },
        {
          label: "Guarantee floor",
          value: deal.guaranteeAmount,
          note:
            selectedArm === "guarantee"
              ? "Guarantee wins because the percentage arm is lower."
              : "Percentage arm wins because it clears the guarantee.",
        },
        ...bonusResult.applied.map((b) => ({
          label: b.label,
          value: b.amount,
          note: b.reason,
        })),
      ],
      finalFormula: `${selectedArm === "percentage" ? "percentage arm" : "guarantee"} + bonuses = ${totalToArtist.toFixed(2)}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: [
        ...bonusResult.notTriggered,
        ...describeInactiveRatchets(bonuses, {
          tickets,
          capacity: venueCapacity,
          activePercentage: effectivePercentage,
        }),
      ],
    };
  }

  // ---------- everything else: not supported ----------
  const friendlyName: Record<Deal["dealType"], string> = {
    flat: "Flat guarantee",
    percentage_of_gross: "Percentage of gross",
    percentage_of_net: "Percentage of net",
    vs: "Vs deal (guarantee vs %)",
    door: "Door deal",
  };

  return {
    supported: false,
    dealType: deal.dealType,
    reason:
      `${friendlyName[deal.dealType]} deals aren't supported in the in-app tool yet. ` +
      `Power users at venues like The Crescent default to spreadsheets for these.`,
  };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function resolvePercentage(
  bonuses: Bonus[],
  fallbackPercentage: number,
  ctx: { tickets: number; capacity?: number },
) {
  const ratchet = bonuses.find((b) => b.type === "tier_ratchet");
  if (!ratchet || ctx.capacity == null || ctx.capacity === 0) {
    return fallbackPercentage;
  }

  const soldRatio = ctx.tickets / ctx.capacity;
  const tier = ratchet.tiers.find(
    (t) => soldRatio >= t.from && (t.to == null || soldRatio < t.to),
  );

  return tier?.percentage ?? fallbackPercentage;
}

function describeInactiveRatchets(
  bonuses: Bonus[],
  ctx: { tickets: number; capacity?: number; activePercentage: number },
) {
  const ratchets = bonuses.filter((b) => b.type === "tier_ratchet");
  if (ratchets.length === 0) return [];

  return ratchets.map((b) => {
    const ratio =
      ctx.capacity != null && ctx.capacity > 0
        ? `${Math.round((ctx.tickets / ctx.capacity) * 100)}% sold`
        : "capacity unknown";

    return {
      label: b.label,
      amount: 0,
      reason: `Evaluated at ${ratio}; active share is ${(ctx.activePercentage * 100).toFixed(0)}%.`,
    };
  });
}

/** Evaluate a list of bonuses against the show's actual numbers. */
function applyBonuses(
  bonuses: Bonus[],
  ctx: { gross: number; tickets: number; capacity?: number },
) {
  const applied: { label: string; amount: number; reason: string }[] = [];
  const notTriggered: { label: string; amount: number; reason: string }[] = [];

  for (const b of bonuses) {
    if (b.type === "gross_threshold") {
      if (ctx.gross >= b.threshold) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `Gross ${ctx.gross.toLocaleString()} ≥ ${b.threshold.toLocaleString()}`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason: `Gross ${ctx.gross.toLocaleString()} < ${b.threshold.toLocaleString()}`,
        });
      }
    } else if (b.type === "sellout") {
      if (ctx.capacity != null && ctx.tickets >= ctx.capacity * 0.95) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} of ${ctx.capacity} sold`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason:
            ctx.capacity != null
              ? `${ctx.tickets} of ${ctx.capacity} sold (sellout = ≥95%)`
              : `Capacity unknown — can't evaluate`,
        });
      }
    } else if (b.type === "attendance_threshold") {
      if (ctx.tickets >= b.threshold) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} ≥ ${b.threshold}`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} < ${b.threshold}`,
        });
      }
    } else if (b.type === "tier_ratchet") {
      // Tier ratchets fundamentally change the percentage structure. The
      // current engine only supports flat % of gross — we can't apply a
      // ratcheting structure on top of it without knowing which deal type
      // it's modifying. Report as not-applicable.
      notTriggered.push({
        label: b.label,
        amount: 0,
        reason: "Tier ratchets need vs-deal or % of net support — not yet handled",
      });
    }
  }

  return {
    applied,
    notTriggered,
    totalApplied: applied.reduce((s, b) => s + b.amount, 0),
  };
}
