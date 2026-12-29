import {
  DEFAULT_PRICING_MATRIX,
  LOCKER_RATES,
  type PlanPricingRow,
  type PlanTenure,
} from "@/lib/pricingMatrix";
import { isMongoAvailable } from "@/lib/hybridDb";
import { AdminSettings } from "@/models/AdminSettings";
import { loadDiskState, saveDiskSection } from "@/lib/diskStore";

export interface ActivePricingConfig {
  pricingMatrix: PlanPricingRow[];
  lockerRates: Record<PlanTenure, number>;
  oneTimeRegistrationFee: number;
}

declare global {
  // eslint-disable-next-line no-var
  var eszPricingMatrix: PlanPricingRow[] | undefined;
  // eslint-disable-next-line no-var
  var eszLockerRates: Record<PlanTenure, number> | undefined;
  // eslint-disable-next-line no-var
  var eszOneTimeRegFee: number | undefined;
}

function cloneMatrix(matrix: PlanPricingRow[]): PlanPricingRow[] {
  return matrix.map((row) => ({ ...row }));
}

function toValidAmount(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num);
}

export function sanitizePricingMatrix(raw: unknown): PlanPricingRow[] {
  const base = cloneMatrix(DEFAULT_PRICING_MATRIX);
  if (!Array.isArray(raw) || raw.length === 0) return base;

  return base.map((defaultRow) => {
    const match = raw.find(
      (item: any) => item && typeof item === "object" && item.shiftId === defaultRow.shiftId
    ) as Partial<PlanPricingRow> | undefined;

    if (!match) return defaultRow;

    return {
      shiftId: defaultRow.shiftId,
      shiftName: defaultRow.shiftName,
      hours: defaultRow.hours,
      one_visit: toValidAmount(match.one_visit, defaultRow.one_visit),
      week: toValidAmount(match.week, defaultRow.week),
      month: toValidAmount(match.month, defaultRow.month),
      weekend: toValidAmount(match.weekend, defaultRow.weekend),
    };
  });
}

export function sanitizeLockerRates(raw: unknown): Record<PlanTenure, number> {
  const base = { ...LOCKER_RATES };
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  return {
    one_visit: toValidAmount(obj.one_visit, base.one_visit),
    week: toValidAmount(obj.week, base.week),
    month: toValidAmount(obj.month, base.month),
    weekend: toValidAmount(obj.weekend, base.weekend),
  };
}

function getMemoryPricingConfig(): ActivePricingConfig {
  const disk = loadDiskState().pricing;
  if (!global.eszPricingMatrix) {
    global.eszPricingMatrix = disk?.pricingMatrix
      ? sanitizePricingMatrix(disk.pricingMatrix)
      : cloneMatrix(DEFAULT_PRICING_MATRIX);
  }
  if (!global.eszLockerRates) {
    global.eszLockerRates = disk?.lockerRates
      ? sanitizeLockerRates(disk.lockerRates)
      : { ...LOCKER_RATES };
  }
  if (typeof global.eszOneTimeRegFee !== "number") {
    global.eszOneTimeRegFee =
      typeof disk?.oneTimeRegistrationFee === "number"
        ? toValidAmount(disk.oneTimeRegistrationFee, 200)
        : 200;
  }
  return {
    pricingMatrix: cloneMatrix(global.eszPricingMatrix),
    lockerRates: { ...global.eszLockerRates },
    oneTimeRegistrationFee: global.eszOneTimeRegFee,
  };
}

export async function getActivePricingConfig(): Promise<ActivePricingConfig> {
  const mem = getMemoryPricingConfig();

  try {
    if (await isMongoAvailable()) {
      const settings = await AdminSettings.findOne()
        .select("pricingMatrix lockerRates oneTimeRegistrationFee")
        .lean();

      if (settings) {
        if (Array.isArray(settings.pricingMatrix) && settings.pricingMatrix.length > 0) {
          const cleanMatrix = sanitizePricingMatrix(settings.pricingMatrix);
          global.eszPricingMatrix = cleanMatrix;
          mem.pricingMatrix = cloneMatrix(cleanMatrix);
        }
        if (settings.lockerRates && typeof settings.lockerRates === "object") {
          const cleanLockers = sanitizeLockerRates(settings.lockerRates);
          global.eszLockerRates = cleanLockers;
          mem.lockerRates = { ...cleanLockers };
        }
        if (typeof settings.oneTimeRegistrationFee === "number") {
          const cleanReg = toValidAmount(settings.oneTimeRegistrationFee, 200);
          global.eszOneTimeRegFee = cleanReg;
          mem.oneTimeRegistrationFee = cleanReg;
        }
      }
    }
  } catch (err) {
    console.warn("[pricingStore] Mongo read fallback:", err);
  }

  return mem;
}

export async function setActivePricingConfig(
  updates: Partial<{
    pricingMatrix: unknown;
    lockerRates: unknown;
    oneTimeRegistrationFee: unknown;
  }>
): Promise<ActivePricingConfig> {
  const current = getMemoryPricingConfig();
  const next: ActivePricingConfig = {
    pricingMatrix:
      updates.pricingMatrix !== undefined
        ? sanitizePricingMatrix(updates.pricingMatrix)
        : current.pricingMatrix,
    lockerRates:
      updates.lockerRates !== undefined
        ? sanitizeLockerRates(updates.lockerRates)
        : current.lockerRates,
    oneTimeRegistrationFee:
      updates.oneTimeRegistrationFee !== undefined
        ? toValidAmount(updates.oneTimeRegistrationFee, current.oneTimeRegistrationFee)
        : current.oneTimeRegistrationFee,
  };

  global.eszPricingMatrix = cloneMatrix(next.pricingMatrix);
  global.eszLockerRates = { ...next.lockerRates };
  global.eszOneTimeRegFee = next.oneTimeRegistrationFee;
  saveDiskSection("pricing", {
    pricingMatrix: next.pricingMatrix,
    lockerRates: next.lockerRates,
    oneTimeRegistrationFee: next.oneTimeRegistrationFee,
  });

  try {
    if (await isMongoAvailable()) {
      await AdminSettings.findOneAndUpdate(
        {},
        {
          $set: {
            pricingMatrix: next.pricingMatrix,
            lockerRates: next.lockerRates,
            oneTimeRegistrationFee: next.oneTimeRegistrationFee,
          },
        },
        { upsert: true }
      );
    }
  } catch (err) {
    console.warn("[pricingStore] Mongo write fallback:", err);
  }

  return next;
}
