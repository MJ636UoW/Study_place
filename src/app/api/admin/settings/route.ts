import { NextRequest, NextResponse } from "next/server";
import { isMongoAvailable } from "@/lib/hybridDb";
import { AdminSettings } from "@/models/AdminSettings";
import { hashPassword, comparePassword } from "@/lib/auth";
import { isTest101Active, setTest101Active } from "@/lib/testPass101";
import { getActivePricingConfig, setActivePricingConfig } from "@/lib/pricingStore";

export const dynamic = "force-dynamic";

// Resilient memory cache if MongoDB is offline
let cachedSettings = {
  adminEmail: "admin@elitestudyzone.in",
  adminPasswordHash: "",
  upiId: "BHARATPE2E0Z0S9E5R09638@unitype",
  accountHolder: "Varunkumar Ravindra Shetty",
  accountNumber: "50200084920192",
  ifscCode: "HDFC0000123",
  qrCodeUrl: "/upi-qr.jpg",
  centerPhone: "+91 98753 59327",
  razorpayKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  stripePublishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  phonepeMerchantId: process.env.PHONEPE_MERCHANT_ID || "",
  phonepeSaltKey: process.env.PHONEPE_SALT_KEY || "",
  phonepeSaltIndex: process.env.PHONEPE_SALT_INDEX || "1",
  phonepeEnv: (process.env.PHONEPE_ENV === "UAT" ? "UAT" : "PROD") as "PROD" | "UAT",
  phonepeApiVersion: (process.env.PHONEPE_API_VERSION === "V1" ? "V1" : "V2") as "V1" | "V2",
  gmailUser: process.env.GMAIL_USER || "",
  gmailAppPass: process.env.GMAIL_APP_PASS || "",
  googleClientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "",
  whatsappPhoneId: process.env.WHATSAPP_PHONE_ID || "",
  whatsappToken: process.env.WHATSAPP_ACCESS_TOKEN || "",
  whatsappNumber: process.env.WHATSAPP_NUMBER || "+91 93246 89280",
  whatsappVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "esz_whatsapp_verify_token_2026",
  heroHeadline: "Your Space for Focus, Productivity & Success.",
  heroTagline: "Welcome to Elite Study Zone",
  heroWelcomeText: "A peaceful, fully air-conditioned, distraction-free sanctuary designed for serious aspirants, students, and professionals in Ghatkopar West, Mumbai.",
  topBannerText: "📍 Amrut Nagar, Ghatkopar West • 24/7 QR Code Door Access • Flexible Passes from ₹49/hr",
  heroImageUrl: "/videos/center-entrance-poster.jpg",
  galleryImages: ["/workstations/seat-09.jpg", "/workstations/seat-10.jpg", "/workstations/seat-14.jpg"],
  hourlyRate: 49,
  dayPassRate: 249,
  weeklyRate: 799,
  monthlyRate: 2499,
  oneTimeRegistrationFee: 200,
  wifiSsid: "EliteStudy_5G",
  wifiPassword: "FocusQuiet2026",
  centerAddress: "Amrut Nagar, Near Shreyas Cinema, LBS Marg, Ghatkopar West, Mumbai 400086",
  workstationLayoutImage: "/room-layout.png",
  lockerLayoutImage: "/videos/center-entrance-poster.jpg",
  seatCustomImages: {} as Record<string, string>,
  lockerCustomImages: {} as Record<string, string>,
  lockerCount: 15,
  doorQrCode: process.env.DOOR_MACHINE_QR_CODE || "ESZ-DOOR-SDE7261100184",
  doorUnlockApiUrl: process.env.FITFAAT_DOOR_UNLOCK_URL || "",
};

export async function GET() {
  const pricing = await getActivePricingConfig();
  try {
    const mongoOk = await isMongoAvailable();
    if (mongoOk) {
      let settings = await AdminSettings.findOne();
      if (!settings) {
        settings = await AdminSettings.create(cachedSettings);
      }
      return NextResponse.json({
        success: true,
        settings: {
          adminEmail: settings.adminEmail,
          upiId: settings.upiId,
          accountHolder: settings.accountHolder,
          accountNumber: settings.accountNumber,
          ifscCode: settings.ifscCode,
          qrCodeUrl: settings.qrCodeUrl,
          centerPhone: settings.centerPhone,
          razorpayKeyId: settings.razorpayKeyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "",
          razorpayKeySecret: settings.razorpayKeySecret ? "••••••••" : "",
          stripePublishableKey: settings.stripePublishableKey || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "",
          stripeSecretKey: settings.stripeSecretKey ? "••••••••" : "",
          phonepeMerchantId: settings.phonepeMerchantId || process.env.PHONEPE_MERCHANT_ID || "",
          phonepeSaltKey: settings.phonepeSaltKey ? "••••••••" : "",
          phonepeSaltIndex: settings.phonepeSaltIndex || process.env.PHONEPE_SALT_INDEX || "1",
          phonepeEnv: settings.phonepeEnv || (process.env.PHONEPE_ENV === "UAT" ? "UAT" : "PROD"),
          phonepeApiVersion: settings.phonepeApiVersion || (process.env.PHONEPE_API_VERSION === "V1" ? "V1" : "V2"),
          gmailUser: settings.gmailUser || process.env.GMAIL_USER || "",
          gmailAppPass: settings.gmailAppPass ? "••••••••" : "",
          googleClientId: settings.googleClientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "",
          whatsappPhoneId: settings.whatsappPhoneId || process.env.WHATSAPP_PHONE_ID || "",
          whatsappToken: settings.whatsappToken ? "••••••••" : "",
          whatsappNumber: settings.whatsappNumber || "+91 93246 89280",
          whatsappVerifyToken: settings.whatsappVerifyToken || "esz_whatsapp_verify_token_2026",
          heroHeadline: settings.heroHeadline || cachedSettings.heroHeadline,
          heroTagline: settings.heroTagline || cachedSettings.heroTagline,
          heroWelcomeText: settings.heroWelcomeText || cachedSettings.heroWelcomeText,
          topBannerText: settings.topBannerText || cachedSettings.topBannerText,
          heroImageUrl: settings.heroImageUrl || cachedSettings.heroImageUrl,
          galleryImages: settings.galleryImages || cachedSettings.galleryImages,
          hourlyRate: settings.hourlyRate || 49,
          dayPassRate: settings.dayPassRate || 249,
          weeklyRate: settings.weeklyRate || 799,
          monthlyRate: settings.monthlyRate || 2499,
          oneTimeRegistrationFee: pricing.oneTimeRegistrationFee,
          pricingMatrix: pricing.pricingMatrix,
          lockerRates: pricing.lockerRates,
          wifiSsid: settings.wifiSsid || "EliteStudy_5G",
          wifiPassword: settings.wifiPassword || "FocusQuiet2026",
          centerAddress: settings.centerAddress || cachedSettings.centerAddress,
          workstationLayoutImage: settings.workstationLayoutImage || cachedSettings.workstationLayoutImage,
          lockerLayoutImage: settings.lockerLayoutImage || cachedSettings.lockerLayoutImage,
          seatCustomImages: settings.seatCustomImages ? (settings.seatCustomImages instanceof Map ? Object.fromEntries(settings.seatCustomImages) : settings.seatCustomImages) : cachedSettings.seatCustomImages,
          lockerCustomImages: settings.lockerCustomImages ? (settings.lockerCustomImages instanceof Map ? Object.fromEntries(settings.lockerCustomImages) : settings.lockerCustomImages) : cachedSettings.lockerCustomImages,
          lockerCount: settings.lockerCount || cachedSettings.lockerCount,
          doorQrCode: settings.doorQrCode || cachedSettings.doorQrCode,
          doorUnlockApiUrl: settings.doorUnlockApiUrl || cachedSettings.doorUnlockApiUrl,
          testPass101Active: await isTest101Active(),
        },
      });
    }
  } catch (err) {
    console.warn("MongoDB settings fetch fallback:", err);
  }

  return NextResponse.json({
    success: true,
    settings: {
      ...cachedSettings,
      razorpayKeySecret: cachedSettings.razorpayKeySecret ? "••••••••" : "",
      stripeSecretKey: cachedSettings.stripeSecretKey ? "••••••••" : "",
      gmailAppPass: cachedSettings.gmailAppPass ? "••••••••" : "",
      oneTimeRegistrationFee: pricing.oneTimeRegistrationFee,
      pricingMatrix: pricing.pricingMatrix,
      lockerRates: pricing.lockerRates,
      testPass101Active: await isTest101Active(),
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      adminEmail,
      currentPassword,
      newPassword,
      upiId,
      accountHolder,
      accountNumber,
      ifscCode,
      qrCodeUrl,
      centerPhone,
      razorpayKeyId,
      razorpayKeySecret,
      stripePublishableKey,
      stripeSecretKey,
      phonepeMerchantId,
      phonepeSaltKey,
      phonepeSaltIndex,
      phonepeEnv,
      phonepeApiVersion,
      gmailUser,
      gmailAppPass,
      googleClientId,
      whatsappPhoneId,
      whatsappToken,
      whatsappNumber,
      whatsappVerifyToken,
      heroHeadline,
      heroTagline,
      heroWelcomeText,
      topBannerText,
      heroImageUrl,
      galleryImages,
      hourlyRate,
      dayPassRate,
      weeklyRate,
      monthlyRate,
      oneTimeRegistrationFee,
      pricingMatrix,
      lockerRates,
      wifiSsid,
      wifiPassword,
      centerAddress,
      workstationLayoutImage,
      lockerLayoutImage,
      seatCustomImages,
      lockerCustomImages,
      lockerCount,
      doorQrCode,
      doorUnlockApiUrl,
      testPass101Active,
    } = body;

    const mongoOk = await isMongoAvailable();
    let settingsDoc = null;

    if (mongoOk) {
      settingsDoc = await AdminSettings.findOne();
      if (!settingsDoc) {
        settingsDoc = await AdminSettings.create(cachedSettings);
      }
    }

    // 1. Password update if requested
    if (newPassword) {
      if (currentPassword && settingsDoc?.adminPasswordHash) {
        const matches = await comparePassword(currentPassword, settingsDoc.adminPasswordHash);
        if (!matches) {
          return NextResponse.json({ error: "Current password does not match." }, { status: 400 });
        }
      }
      const newHash = await hashPassword(newPassword);
      if (settingsDoc) settingsDoc.adminPasswordHash = newHash;
      cachedSettings.adminPasswordHash = newHash;
    }

    // 2. Email update if provided
    if (adminEmail && adminEmail.includes("@")) {
      const cleanEmail = adminEmail.trim().toLowerCase();
      if (settingsDoc) settingsDoc.adminEmail = cleanEmail;
      cachedSettings.adminEmail = cleanEmail;
    }

    // 3. Payment details update
    if (upiId !== undefined) {
      if (settingsDoc) settingsDoc.upiId = upiId.trim();
      cachedSettings.upiId = upiId.trim();
    }

    if (accountHolder !== undefined) {
      if (settingsDoc) settingsDoc.accountHolder = accountHolder.trim();
      cachedSettings.accountHolder = accountHolder.trim();
    }

    if (accountNumber !== undefined) {
      if (settingsDoc) settingsDoc.accountNumber = accountNumber.trim();
      cachedSettings.accountNumber = accountNumber.trim();
    }

    if (ifscCode !== undefined) {
      if (settingsDoc) settingsDoc.ifscCode = ifscCode.trim();
      cachedSettings.ifscCode = ifscCode.trim();
    }

    if (qrCodeUrl !== undefined) {
      if (settingsDoc) settingsDoc.qrCodeUrl = qrCodeUrl.trim();
      cachedSettings.qrCodeUrl = qrCodeUrl.trim();
    }

    if (centerPhone !== undefined) {
      if (settingsDoc) settingsDoc.centerPhone = centerPhone.trim();
      cachedSettings.centerPhone = centerPhone.trim();
    }

    if (razorpayKeyId !== undefined) {
      if (settingsDoc) settingsDoc.razorpayKeyId = razorpayKeyId.trim();
      cachedSettings.razorpayKeyId = razorpayKeyId.trim();
    }

    if (razorpayKeySecret !== undefined && razorpayKeySecret && !razorpayKeySecret.includes("••")) {
      if (settingsDoc) settingsDoc.razorpayKeySecret = razorpayKeySecret.trim();
      cachedSettings.razorpayKeySecret = razorpayKeySecret.trim();
    }

    if (stripePublishableKey !== undefined) {
      if (settingsDoc) settingsDoc.stripePublishableKey = stripePublishableKey.trim();
      cachedSettings.stripePublishableKey = stripePublishableKey.trim();
    }

    if (stripeSecretKey !== undefined && stripeSecretKey && !stripeSecretKey.includes("••")) {
      if (settingsDoc) settingsDoc.stripeSecretKey = stripeSecretKey.trim();
      cachedSettings.stripeSecretKey = stripeSecretKey.trim();
    }

    if (phonepeMerchantId !== undefined) {
      if (settingsDoc) settingsDoc.phonepeMerchantId = phonepeMerchantId.trim();
      cachedSettings.phonepeMerchantId = phonepeMerchantId.trim();
    }

    if (phonepeSaltKey !== undefined && phonepeSaltKey && !phonepeSaltKey.includes("••")) {
      if (settingsDoc) settingsDoc.phonepeSaltKey = phonepeSaltKey.trim();
      cachedSettings.phonepeSaltKey = phonepeSaltKey.trim();
    }

    if (phonepeSaltIndex !== undefined) {
      const idx = String(phonepeSaltIndex).trim() || "1";
      if (settingsDoc) settingsDoc.phonepeSaltIndex = idx;
      cachedSettings.phonepeSaltIndex = idx;
    }

    if (phonepeEnv === "PROD" || phonepeEnv === "UAT") {
      if (settingsDoc) settingsDoc.phonepeEnv = phonepeEnv;
      cachedSettings.phonepeEnv = phonepeEnv;
    }

    if (phonepeApiVersion === "V1" || phonepeApiVersion === "V2") {
      if (settingsDoc) settingsDoc.phonepeApiVersion = phonepeApiVersion;
      cachedSettings.phonepeApiVersion = phonepeApiVersion;
    }

    if (gmailUser !== undefined) {
      if (settingsDoc) settingsDoc.gmailUser = gmailUser.trim();
      cachedSettings.gmailUser = gmailUser.trim();
    }

    if (gmailAppPass !== undefined && gmailAppPass && !gmailAppPass.includes("••")) {
      const cleanPass = gmailAppPass.trim().replace(/\s+/g, "");
      if (settingsDoc) settingsDoc.gmailAppPass = cleanPass;
      cachedSettings.gmailAppPass = cleanPass;
    }

    if (googleClientId !== undefined) {
      if (settingsDoc) settingsDoc.googleClientId = googleClientId.trim();
      cachedSettings.googleClientId = googleClientId.trim();
    }

    if (whatsappPhoneId !== undefined) {
      if (settingsDoc) settingsDoc.whatsappPhoneId = whatsappPhoneId.trim();
      cachedSettings.whatsappPhoneId = whatsappPhoneId.trim();
    }

    if (whatsappToken !== undefined && whatsappToken && !whatsappToken.includes("••")) {
      if (settingsDoc) settingsDoc.whatsappToken = whatsappToken.trim();
      cachedSettings.whatsappToken = whatsappToken.trim();
    }

    if (whatsappNumber !== undefined) {
      if (settingsDoc) settingsDoc.whatsappNumber = whatsappNumber.trim();
      cachedSettings.whatsappNumber = whatsappNumber.trim();
    }

    if (whatsappVerifyToken !== undefined) {
      if (settingsDoc) settingsDoc.whatsappVerifyToken = whatsappVerifyToken.trim();
      cachedSettings.whatsappVerifyToken = whatsappVerifyToken.trim();
    }

    // CMS Content Fields
    if (heroHeadline !== undefined) {
      if (settingsDoc) settingsDoc.heroHeadline = heroHeadline.trim();
      cachedSettings.heroHeadline = heroHeadline.trim();
    }

    if (heroTagline !== undefined) {
      if (settingsDoc) settingsDoc.heroTagline = heroTagline.trim();
      cachedSettings.heroTagline = heroTagline.trim();
    }

    if (heroWelcomeText !== undefined) {
      if (settingsDoc) settingsDoc.heroWelcomeText = heroWelcomeText.trim();
      cachedSettings.heroWelcomeText = heroWelcomeText.trim();
    }

    if (topBannerText !== undefined) {
      if (settingsDoc) settingsDoc.topBannerText = topBannerText.trim();
      cachedSettings.topBannerText = topBannerText.trim();
    }

    if (heroImageUrl !== undefined) {
      if (settingsDoc) settingsDoc.heroImageUrl = heroImageUrl.trim();
      cachedSettings.heroImageUrl = heroImageUrl.trim();
    }

    if (galleryImages !== undefined && Array.isArray(galleryImages)) {
      if (settingsDoc) settingsDoc.galleryImages = galleryImages;
      cachedSettings.galleryImages = galleryImages;
    }

    if (hourlyRate !== undefined) {
      const val = Number(hourlyRate);
      if (!isNaN(val) && val > 0) {
        if (settingsDoc) settingsDoc.hourlyRate = val;
        cachedSettings.hourlyRate = val;
      }
    }

    if (dayPassRate !== undefined) {
      const val = Number(dayPassRate);
      if (!isNaN(val) && val > 0) {
        if (settingsDoc) settingsDoc.dayPassRate = val;
        cachedSettings.dayPassRate = val;
      }
    }

    if (weeklyRate !== undefined) {
      const val = Number(weeklyRate);
      if (!isNaN(val) && val > 0) {
        if (settingsDoc) settingsDoc.weeklyRate = val;
        cachedSettings.weeklyRate = val;
      }
    }

    if (monthlyRate !== undefined) {
      const val = Number(monthlyRate);
      if (!isNaN(val) && val > 0) {
        if (settingsDoc) settingsDoc.monthlyRate = val;
        cachedSettings.monthlyRate = val;
      }
    }

    if (oneTimeRegistrationFee !== undefined) {
      const val = Number(oneTimeRegistrationFee);
      if (!isNaN(val) && val >= 0) {
        if (settingsDoc) settingsDoc.oneTimeRegistrationFee = val;
        cachedSettings.oneTimeRegistrationFee = val;
      }
    }

    if (wifiSsid !== undefined) {
      if (settingsDoc) settingsDoc.wifiSsid = wifiSsid.trim();
      cachedSettings.wifiSsid = wifiSsid.trim();
    }

    if (wifiPassword !== undefined) {
      if (settingsDoc) settingsDoc.wifiPassword = wifiPassword.trim();
      cachedSettings.wifiPassword = wifiPassword.trim();
    }

    if (centerAddress !== undefined) {
      if (settingsDoc) settingsDoc.centerAddress = centerAddress.trim();
      cachedSettings.centerAddress = centerAddress.trim();
    }

    if (workstationLayoutImage !== undefined) {
      if (settingsDoc) settingsDoc.workstationLayoutImage = workstationLayoutImage.trim();
      cachedSettings.workstationLayoutImage = workstationLayoutImage.trim();
    }

    if (lockerLayoutImage !== undefined) {
      if (settingsDoc) settingsDoc.lockerLayoutImage = lockerLayoutImage.trim();
      cachedSettings.lockerLayoutImage = lockerLayoutImage.trim();
    }

    if (seatCustomImages !== undefined && typeof seatCustomImages === "object") {
      if (settingsDoc) settingsDoc.seatCustomImages = seatCustomImages;
      cachedSettings.seatCustomImages = { ...cachedSettings.seatCustomImages, ...seatCustomImages };
    }

    if (lockerCustomImages !== undefined && typeof lockerCustomImages === "object") {
      if (settingsDoc) settingsDoc.lockerCustomImages = lockerCustomImages;
      cachedSettings.lockerCustomImages = { ...cachedSettings.lockerCustomImages, ...lockerCustomImages };
    }

    if (lockerCount !== undefined) {
      const cnt = Number(lockerCount);
      if (!isNaN(cnt) && cnt > 0) {
        if (settingsDoc) settingsDoc.lockerCount = cnt;
        cachedSettings.lockerCount = cnt;
      }
    }

    if (doorQrCode !== undefined) {
      const val = String(doorQrCode).trim() || "ESZ-DOOR-SDE7261100184";
      if (settingsDoc) settingsDoc.doorQrCode = val;
      cachedSettings.doorQrCode = val;
    }

    if (doorUnlockApiUrl !== undefined) {
      const val = String(doorUnlockApiUrl).trim();
      if (settingsDoc) settingsDoc.doorUnlockApiUrl = val;
      cachedSettings.doorUnlockApiUrl = val;
    }

    if (typeof testPass101Active === "boolean") {
      await setTest101Active(testPass101Active);
      if (settingsDoc) settingsDoc.testPass101Active = testPass101Active;
    }

    const updatedPricing = await setActivePricingConfig({
      ...(pricingMatrix !== undefined ? { pricingMatrix } : {}),
      ...(lockerRates !== undefined ? { lockerRates } : {}),
      ...(oneTimeRegistrationFee !== undefined ? { oneTimeRegistrationFee } : {}),
    });
    cachedSettings.oneTimeRegistrationFee = updatedPricing.oneTimeRegistrationFee;
    if (settingsDoc) {
      settingsDoc.pricingMatrix = updatedPricing.pricingMatrix;
      settingsDoc.lockerRates = updatedPricing.lockerRates;
      settingsDoc.oneTimeRegistrationFee = updatedPricing.oneTimeRegistrationFee;
    }

    if (settingsDoc) {
      await settingsDoc.save();
    }

    return NextResponse.json({
      success: true,
      message: "Admin & Payment settings saved successfully!",
      settings: {
        ...cachedSettings,
        oneTimeRegistrationFee: updatedPricing.oneTimeRegistrationFee,
        pricingMatrix: updatedPricing.pricingMatrix,
        lockerRates: updatedPricing.lockerRates,
      },
    });
  } catch (error: any) {
    console.error("Admin settings save error:", error);
    return NextResponse.json({ error: error.message || "Failed to update settings" }, { status: 500 });
  }
}
