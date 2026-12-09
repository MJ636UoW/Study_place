import { isMongoAvailable } from "@/lib/hybridDb";
import { AdminSettings } from "@/models/AdminSettings";

export const TEST_101_PASS = {
  name: "Test 101",
  email: "test101@elitestudyzone.in",
  phone: "9876500101",
  bookingRef: "TEST-101",
  accessCode: "TEST101",
  fitfaatUserId: "609029",
  fitfaatGymUserId: "649258",
  codeEssl: "GU649258",
  qrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_GU649258_v2.png",
  seatId: "seat-03",
  seatLabel: "Workstation 03 (Seat no 3)",
};

declare global {
  // eslint-disable-next-line no-var
  var eszTest101Active: boolean | undefined;
}

export function matchesTest101Qr(rawQr: string): boolean {
  const clean = (rawQr || "").trim().toUpperCase();
  if (!clean) return false;
  return (
    clean === "TEST101" ||
    clean === "TEST-101" ||
    clean === "TEST 101" ||
    clean === "GU649258" ||
    clean === "QR_GU649258" ||
    clean.includes("GU649258") ||
    clean.startsWith("ESZQR-TEST-101")
  );
}

export async function isTest101Active(): Promise<boolean> {
  if (typeof global.eszTest101Active === "boolean") {
    if (await isMongoAvailable()) {
      try {
        const s = await AdminSettings.findOne().select("testPass101Active").lean();
        if (s && typeof s.testPass101Active === "boolean") {
          global.eszTest101Active = s.testPass101Active;
        }
      } catch {}
    }
    return global.eszTest101Active;
  }

  if (await isMongoAvailable()) {
    try {
      const s = await AdminSettings.findOne().select("testPass101Active").lean();
      if (s && typeof s.testPass101Active === "boolean") {
        global.eszTest101Active = s.testPass101Active;
        return s.testPass101Active;
      }
    } catch {}
  }

  global.eszTest101Active = true;
  return true;
}

export async function setTest101Active(active: boolean): Promise<boolean> {
  global.eszTest101Active = active;
  if (await isMongoAvailable()) {
    try {
      await AdminSettings.findOneAndUpdate(
        {},
        { $set: { testPass101Active: active } },
        { upsert: true }
      );
    } catch (e) {
      console.warn("[Test 101] Mongo toggle persist warning:", e);
    }
  }
  return active;
}
