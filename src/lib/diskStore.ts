import fs from "fs";
import path from "path";

const STORE_DIR = path.join(process.cwd(), ".esz-data");
const STORE_FILE = path.join(STORE_DIR, "state.json");

export interface DiskState {
  users?: Record<string, any>[];
  requests?: any[];
  pricing?: {
    pricingMatrix?: any[];
    lockerRates?: Record<string, number>;
    oneTimeRegistrationFee?: number;
  };
  changeRequests?: any[];
  updatedAt?: string;
}

export function loadDiskState(): DiskState {
  try {
    if (!fs.existsSync(STORE_FILE)) return {};
    const raw = fs.readFileSync(STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDiskSection<K extends keyof DiskState>(key: K, value: DiskState[K]): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    const current = loadDiskState();
    current[key] = value;
    current.updatedAt = new Date().toISOString();
    const tmpFile = `${STORE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(current), "utf8");
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn(`[diskStore] Unable to persist ${String(key)}:`, err);
  }
}
