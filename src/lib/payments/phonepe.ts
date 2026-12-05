import crypto from "crypto";

export interface PhonePeCredentials {
  merchantId: string;
  saltKey: string;
  saltIndex: string;
  env: "PROD" | "UAT";
  isConfigured: boolean;
}

export async function getActivePhonePeCredentials(): Promise<PhonePeCredentials> {
  let merchantId = (process.env.PHONEPE_MERCHANT_ID || "").trim();
  let saltKey = (process.env.PHONEPE_SALT_KEY || "").trim();
  let saltIndex = (process.env.PHONEPE_SALT_INDEX || "1").trim();
  let env: "PROD" | "UAT" = process.env.PHONEPE_ENV === "UAT" ? "UAT" : "PROD";

  try {
    const { isMongoAvailable } = await import("@/lib/hybridDb");
    if (await isMongoAvailable()) {
      const { AdminSettings } = await import("@/models/AdminSettings");
      const settings = await AdminSettings.findOne()
        .select("phonepeMerchantId phonepeSaltKey phonepeSaltIndex phonepeEnv")
        .lean();
      if (settings?.phonepeMerchantId) merchantId = settings.phonepeMerchantId.trim();
      if (settings?.phonepeSaltKey && !settings.phonepeSaltKey.includes("••")) {
        saltKey = settings.phonepeSaltKey.trim();
      }
      if (settings?.phonepeSaltIndex) saltIndex = settings.phonepeSaltIndex.trim();
      if (settings?.phonepeEnv === "UAT" || settings?.phonepeEnv === "PROD") {
        env = settings.phonepeEnv;
      }
    }
  } catch {
    // fallback to env
  }

  const isConfigured = Boolean(
    merchantId &&
      saltKey &&
      !merchantId.includes("placeholder") &&
      !saltKey.includes("placeholder") &&
      saltKey.length > 8
  );

  return {
    merchantId,
    saltKey,
    saltIndex: saltIndex || "1",
    env,
    isConfigured,
  };
}

function getPhonePeBaseUrl(env: "PROD" | "UAT"): string {
  return env === "UAT"
    ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
    : "https://api.phonepe.com/apis/hermes";
}

export async function initiatePhonePePayPage(params: {
  merchantTransactionId: string;
  merchantUserId: string;
  amountPaise: number;
  mobileNumber?: string;
  redirectUrl: string;
  callbackUrl: string;
}): Promise<{ success: boolean; redirectUrl?: string; message: string; raw?: unknown }> {
  const creds = await getActivePhonePeCredentials();
  if (!creds.isConfigured) {
    return {
      success: false,
      message: "PhonePe Merchant ID & Salt Key are not configured in Admin Settings.",
    };
  }

  const payload = {
    merchantId: creds.merchantId,
    merchantTransactionId: params.merchantTransactionId.slice(0, 34),
    merchantUserId: params.merchantUserId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36) || "ESZUSER1",
    amount: Math.round(params.amountPaise),
    redirectUrl: params.redirectUrl,
    redirectMode: "POST",
    callbackUrl: params.callbackUrl,
    mobileNumber: params.mobileNumber ? params.mobileNumber.replace(/\D/g, "").slice(-10) : undefined,
    paymentInstrument: {
      type: "PAY_PAGE",
    },
  };

  const base64Payload = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64");
  const checksumInput = base64Payload + "/pg/v1/pay" + creds.saltKey;
  const sha256 = crypto.createHash("sha256").update(checksumInput).digest("hex");
  const xVerify = `${sha256}###${creds.saltIndex}`;

  const res = await fetch(`${getPhonePeBaseUrl(creds.env)}/pg/v1/pay`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-VERIFY": xVerify,
      Accept: "application/json",
    },
    body: JSON.stringify({ request: base64Payload }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  const redirectUrl = data?.data?.instrumentResponse?.redirectInfo?.url;

  if (res.ok && data?.success && redirectUrl) {
    return {
      success: true,
      redirectUrl,
      message: "PhonePe checkout initialized.",
      raw: data,
    };
  }

  return {
    success: false,
    message: data?.message || `PhonePe API rejected request (HTTP ${res.status}).`,
    raw: data,
  };
}

export async function verifyPhonePeTransactionStatus(merchantTransactionId: string): Promise<{
  success: boolean;
  paid: boolean;
  transactionId?: string;
  amountPaise?: number;
  message: string;
  raw?: unknown;
}> {
  const creds = await getActivePhonePeCredentials();
  if (!creds.isConfigured) {
    return { success: false, paid: false, message: "PhonePe credentials not configured." };
  }

  const cleanTxnId = merchantTransactionId.slice(0, 34);
  const path = `/pg/v1/status/${creds.merchantId}/${cleanTxnId}`;
  const sha256 = crypto
    .createHash("sha256")
    .update(path + creds.saltKey)
    .digest("hex");
  const xVerify = `${sha256}###${creds.saltIndex}`;

  const res = await fetch(`${getPhonePeBaseUrl(creds.env)}${path}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      "X-VERIFY": xVerify,
      "X-MERCHANT-ID": creds.merchantId,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  const isPaid = Boolean(res.ok && data?.success && data?.code === "PAYMENT_SUCCESS");

  return {
    success: res.ok,
    paid: isPaid,
    transactionId: data?.data?.transactionId || cleanTxnId,
    amountPaise: data?.data?.amount,
    message: data?.message || (isPaid ? "Payment verified." : "Payment not completed."),
    raw: data,
  };
}
