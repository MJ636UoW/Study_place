import { connectToDatabase } from "./mongodb";
import { User, IUser } from "@/models/User";
import { HourlyMagicPass, IHourlyMagicPass } from "@/models/HourlyMagicPass";
import { hashPassword, comparePassword } from "./auth";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// Fallback in-memory store if MongoDB Atlas IP whitelist is still being configured
const fallbackUsers: Map<string, Partial<IUser>> = new Map();

// Seed verified FitFaat-synced Monthly 15h (Rs 1) member so portal login works across cold boots even when MongoDB is offline
fallbackUsers.set("rohan.verma1502@elitestudyzone.in", {
  name: "Rohan Verma",
  email: "rohan.verma1502@elitestudyzone.in",
  passwordHash: bcrypt.hashSync("Study@123", 10),
  phone: "9876541502",
  role: "student",
  emailVerified: true,
  authProvider: "email",
  allottedHours: 15,
  usedHours: 0,
  deskNumber: "seat-04",
  lockerNumber: "",
  biometricPin: "150209",
  hasPaidRegistrationFee: true,
  membershipTier: "monthly",
  fitfaatUserId: "609198",
  fitfaatSyncedAt: new Date("2026-12-09T14:53:00.000Z"),
});

fallbackUsers.set("dummy.allday17@elitestudyzone.in", {
  name: "Dummy Test All Day",
  email: "dummy.allday17@elitestudyzone.in",
  passwordHash: bcrypt.hashSync("Study@123", 10),
  phone: "9876541717",
  role: "student",
  emailVerified: true,
  authProvider: "email",
  allottedHours: 15,
  usedHours: 0,
  deskNumber: "seat-05",
  lockerNumber: "",
  biometricPin: "171705",
  hasPaidRegistrationFee: true,
  membershipTier: "monthly",
  fitfaatUserId: "617431",
  fitfaatSyncedAt: new Date("2026-12-17T10:44:00.000Z"),
});

fallbackUsers.set("harshakothawade01@gmail.com", {
  name: "Harsha Kothawade",
  email: "harshakothawade01@gmail.com",
  passwordHash: bcrypt.hashSync("Study@123", 10),
  phone: "8850189340",
  role: "student",
  emailVerified: true,
  authProvider: "email",
  allottedHours: 10,
  usedHours: 0,
  deskNumber: "seat-10",
  lockerNumber: "Locker #10",
  biometricPin: "663878",
  hasPaidRegistrationFee: true,
  membershipTier: "monthly",
  fitfaatUserId: "622933",
  fitfaatSyncedAt: new Date("2026-12-27T06:52:00.000Z"),
});

const fallbackPasses: Map<string, Partial<IHourlyMagicPass>> = new Map();

export async function deleteUsersByPatterns(patterns: string[]) {
  // 1. Clear matching users from fallback memory store
  for (const [email, user] of Array.from(fallbackUsers.entries())) {
    const emailMatch = patterns.some((p) => email.toLowerCase().includes(p.toLowerCase()));
    const nameMatch = user.name && patterns.some((p) => user.name!.toLowerCase().includes(p.toLowerCase()));
    if (emailMatch || nameMatch) {
      fallbackUsers.delete(email);
    }
  }

  // 2. Clear matching users from MongoDB Atlas
  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      const orConditions = patterns.flatMap((p) => [
        { email: { $regex: p, $options: "i" } },
        { name: { $regex: p, $options: "i" } },
      ]);
      if (orConditions.length > 0) {
        const delRes = await User.deleteMany({ $or: orConditions });
        console.log(`[deleteUsersByPatterns] Removed ${delRes.deletedCount} users from MongoDB.`);
        return { deletedCount: delRes.deletedCount, mongo: true };
      }
    } catch (e) {
      console.warn("[deleteUsersByPatterns] MongoDB delete error:", e);
    }
  }
  return { deletedCount: 0, mongo: false };
}

let lastMongoCheck = 0;
let lastMongoStatus = false;
const MONGO_CHECK_INTERVAL = 30000; // 30s cache

export async function isMongoAvailable(): Promise<boolean> {
  const now = Date.now();
  if (lastMongoStatus && now - lastMongoCheck < MONGO_CHECK_INTERVAL) {
    return true;
  }

  try {
    const mongoose = await Promise.race([
      connectToDatabase(),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error("Mongo connection timeout")), 10000)
      ),
    ]);
    lastMongoStatus = !!mongoose;
    if (lastMongoStatus) {
      lastMongoCheck = now;
    }
    return lastMongoStatus;
  } catch {
    lastMongoStatus = false;
    return false;
  }
}

export async function findUserByEmail(email: string) {
  const cleanEmail = email.trim().toLowerCase();
  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      const u = await User.findOne({ email: cleanEmail });
      if (u) return u;
    } catch (e) {
      console.warn("Error querying mongo user:", e);
    }
  }
  return fallbackUsers.get(cleanEmail) || null;
}

export async function findUserByIdentifier(identifier: string) {
  const cleanId = identifier.trim();
  const cleanEmail = cleanId.toLowerCase();
  const digits = cleanId.replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      if (cleanId.includes("@")) {
        const u = await User.findOne({ email: cleanEmail });
        if (u) return u;
      } else if (last10.length >= 7) {
        const u = await User.findOne({
          $or: [
            { phone: { $regex: last10 } },
            { email: cleanEmail },
          ],
        });
        if (u) return u;
      } else {
        const u = await User.findOne({ email: cleanEmail });
        if (u) return u;
      }
    } catch (e) {
      console.warn("Error querying mongo user by identifier:", e);
    }
  }

  // Memory fallback lookup
  if (cleanId.includes("@")) {
    return fallbackUsers.get(cleanEmail) || null;
  }
  for (const user of fallbackUsers.values()) {
    if (user.phone && user.phone.replace(/\D/g, "").endsWith(last10)) {
      return user;
    }
    if (user.email && user.email.toLowerCase() === cleanEmail) {
      return user;
    }
  }
  return null;
}

export async function createUser(userData: {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  authProvider?: "email" | "google";
  emailVerified?: boolean;
}) {
  const cleanEmail = userData.email.trim().toLowerCase();
  const verificationToken = crypto.randomBytes(32).toString("hex");
  const passwordHash = userData.password ? await hashPassword(userData.password) : null;
  const pin = String(Math.floor(100000 + Math.random() * 900000));

  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      const newUser = await User.create({
        name: userData.name.trim(),
        email: cleanEmail,
        passwordHash: passwordHash || undefined,
        phone: userData.phone || "",
        role: "student",
        emailVerified: userData.emailVerified ?? true,
        verificationToken,
        authProvider: userData.authProvider || "email",
        allottedHours: 0,
        usedHours: 0,
        deskNumber: "",
        lockerNumber: "",
        biometricPin: "",
      });
      return { user: newUser, token: verificationToken };
    } catch (e) {
      console.warn("MongoDB create failed, falling back to memory:", e);
    }
  }

  // Resilient memory user
  const memoryUser: Partial<IUser> = {
    name: userData.name.trim(),
    email: cleanEmail,
    passwordHash: passwordHash || undefined,
    phone: userData.phone || "",
    role: "student",
    emailVerified: userData.emailVerified ?? true,
    verificationToken,
    authProvider: userData.authProvider || "email",
    allottedHours: 0,
    usedHours: 0,
    deskNumber: "",
    lockerNumber: "",
    biometricPin: "",
  };
  fallbackUsers.set(cleanEmail, memoryUser);
  return { user: memoryUser, token: verificationToken };
}

/**
 * Upsert a member account into both MongoDB (when available) and the fallback store
 * so email/password login and Access Code login work consistently in all deployment modes.
 */
export async function upsertUserAccount(data: {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  allottedHours?: number;
  deskNumber?: string;
  lockerNumber?: string;
  biometricPin?: string;
  membershipTier?: string;
  hasPaidRegistrationFee?: boolean;
  fitfaatUserId?: string;
}) {
  const cleanEmail = data.email.trim().toLowerCase();
  const passwordHash = data.password ? await hashPassword(data.password) : undefined;
  const now = new Date();

  let mongoUserId = `user-${cleanEmail.split("@")[0]}`;
  let persistedMongo = false;

  if (await isMongoAvailable()) {
    try {
      const updateSet: Record<string, unknown> = {
        name: data.name.trim(),
        email: cleanEmail,
        phone: data.phone || "",
        role: "student",
        emailVerified: true,
        authProvider: "email",
        allottedHours: data.allottedHours ?? 0,
        deskNumber: data.deskNumber || "",
        lockerNumber: data.lockerNumber || "",
        biometricPin: data.biometricPin || "",
        hasPaidRegistrationFee: data.hasPaidRegistrationFee ?? true,
        membershipTier: data.membershipTier || "hourly",
        ...(data.fitfaatUserId ? { fitfaatUserId: data.fitfaatUserId, fitfaatSyncedAt: now } : {}),
      };
      if (passwordHash) {
        updateSet.passwordHash = passwordHash;
      }
      const saved = await User.findOneAndUpdate(
        { email: cleanEmail },
        { $set: updateSet, $setOnInsert: { usedHours: 0 } },
        { upsert: true, new: true }
      );
      if (saved?._id) {
        mongoUserId = String(saved._id);
        persistedMongo = true;
      }
    } catch (e) {
      console.warn("[upsertUserAccount] MongoDB error, updating fallback store:", e);
    }
  }

  const existingMem = fallbackUsers.get(cleanEmail) || {};
  fallbackUsers.set(cleanEmail, {
    ...existingMem,
    name: data.name.trim(),
    email: cleanEmail,
    passwordHash: passwordHash || existingMem.passwordHash,
    phone: data.phone ?? existingMem.phone ?? "",
    role: "student",
    emailVerified: true,
    authProvider: "email",
    allottedHours: data.allottedHours ?? existingMem.allottedHours ?? 0,
    usedHours: existingMem.usedHours ?? 0,
    deskNumber: data.deskNumber ?? existingMem.deskNumber ?? "",
    lockerNumber: data.lockerNumber ?? existingMem.lockerNumber ?? "",
    biometricPin: data.biometricPin ?? existingMem.biometricPin ?? "",
    hasPaidRegistrationFee: data.hasPaidRegistrationFee ?? true,
    membershipTier: (data.membershipTier as any) ?? existingMem.membershipTier ?? "hourly",
    fitfaatUserId: data.fitfaatUserId ?? existingMem.fitfaatUserId,
    fitfaatSyncedAt: data.fitfaatUserId ? now : existingMem.fitfaatSyncedAt,
  });

  return { mongoUserId, persistedMongo };
}

export async function verifyUserCredentials(identifier: string, passwordAttempt: string) {
  const user = await findUserByIdentifier(identifier);
  if (!user) return { ok: false, error: "No account found with this email or mobile number. Please register." };

  if (user.passwordHash) {
    const matches = await comparePassword(passwordAttempt, user.passwordHash);
    if (!matches) return { ok: false, error: "Incorrect password. Please try again." };
  }

  if (!user.emailVerified) {
    return {
      ok: false,
      error: "Your email address is pending confirmation. Please click the confirmation link in your email.",
      unverified: true,
    };
  }

  return { ok: true, user };
}

export async function verifyEmailToken(email: string, token: string) {
  const cleanEmail = email.trim().toLowerCase();
  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      const user = await User.findOne({ email: cleanEmail });
      if (user) {
        if (user.verificationToken === token || user.emailVerified) {
          user.emailVerified = true;
          user.verificationToken = null;
          await user.save();
          return { ok: true, user };
        }
      }
    } catch (e) {
      console.warn("MongoDB verifyEmailToken error:", e);
    }
  }

  // Memory store verification
  const memUser = fallbackUsers.get(cleanEmail);
  if (memUser) {
    memUser.emailVerified = true;
    memUser.verificationToken = null;
    return { ok: true, user: memUser };
  }

  return { ok: false, error: "Invalid token or user not found" };
}

export async function createMagicPass(email: string, hours: number, name: string = "Hourly Scholar") {
  const cleanEmail = email.trim().toLowerCase();
  const pin = Math.floor(100000 + Math.random() * 900000).toString();
  const durationHours = Math.max(1, Math.min(12, Number(hours) || 2));
  const expiresAt = new Date(Date.now() + durationHours * 3600 * 1000);

  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      await HourlyMagicPass.create({
        pin,
        email: cleanEmail,
        userName: name,
        hoursAllocated: durationHours,
        expiresAt,
        status: "ACTIVE",
      });
    } catch (e) {
      console.warn("MongoDB create magic pass fallback:", e);
    }
  }

  fallbackPasses.set(pin, {
    pin,
    email: cleanEmail,
    userName: name,
    hoursAllocated: durationHours,
    expiresAt,
    status: "ACTIVE",
  });

  return { pin, durationHours, expiresAt };
}

export async function findPassOrUserByCode(rawCode: string) {
  const clean = (rawCode || "").trim().toUpperCase().replace(/^#/, "");
  if (!clean) return null;

  // 1. Check Hourly Magic Pass in Mongo or fallback
  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    try {
      const pass = await HourlyMagicPass.findOne({ pin: clean });
      if (pass) {
        return {
          type: "magic_pass" as const,
          name: pass.userName || "Hourly Scholar",
          email: pass.email,
          pin: pass.pin,
          expiresAt: pass.expiresAt,
          deskNumber: "Hourly Flex Desk",
        };
      }
    } catch (_) {}
  }

  const memoryPass = fallbackPasses.get(clean);
  if (memoryPass) {
    return {
      type: "magic_pass" as const,
      name: memoryPass.userName || "Hourly Scholar",
      email: memoryPass.email || "scholar@elitestudyzone.in",
      pin: memoryPass.pin,
      expiresAt: memoryPass.expiresAt,
      deskNumber: "Hourly Flex Desk",
    };
  }

  // 2. Check User by biometric PIN
  if (mongoOk) {
    try {
      const u = await User.findOne({ biometricPin: clean });
      if (u) {
        return {
          type: "member" as const,
          name: u.name,
          email: u.email,
          pin: u.biometricPin,
          deskNumber: u.deskNumber || "Dedicated Desk",
        };
      }
    } catch (_) {}
  }

  for (const [, u] of fallbackUsers.entries()) {
    if (u.biometricPin === clean) {
      return {
        type: "member" as const,
        name: u.name || "Scholar Member",
        email: u.email || "scholar@elitestudyzone.in",
        pin: u.biometricPin,
        deskNumber: u.deskNumber || "Dedicated Desk",
      };
    }
  }

  return null;
}
