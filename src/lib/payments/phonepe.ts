import crypto from "crypto";

export interface PhonePeCredentials {
  merchantId: string; // v1 Merchant ID OR v2 Client ID
  saltKey: string; // v1 Salt Key OR v2 Client Secret
  saltIndex: string; // v1 Salt Index OR v2 Client Version (default "1")
  env: "PROD" | "UAT";
  apiVersion: "V1" | "V2";
  isConfigured: boolean;
}

export async function getActivePhonePeCredentials(): Promise<PhonePeCredentials> {
  let merchantId = (process.env.PHONEPE_CLIENT_ID || process.env.PHONEPE_MERCHANT_ID || "").trim();
  let saltKey = (process.env.PHONEPE_CLIENT_SECRET || process.env.PHONEPE_SALT_KEY || "").trim();
  let saltIndex = (process.env.PHONEPE_CLIENT_VERSION || process.env.PHONEPE_SALT_INDEX || "1").trim();
  let env: "PROD" | "UAT" = process.env.PHONEPE_ENV === "UAT" ? "UAT" : "PROD";
  let apiVersion: "V1" | "V2" = process.env.PHONEPE_API_VERSION === "V1" ? "V1" : "V2";

  try {
    const { isMongoAvailable } = await import("@/lib/hybridDb");
    if (await isMongoAvailable()) {
      const { AdminSettings } = await import("@/models/AdminSettings");
      const settings = await AdminSettings.findOne()
        .select("phonepeMerchantId phonepeSaltKey phonepeSaltIndex phonepeEnv phonepeApiVersion")
        .lean();
      if (settings?.phonepeMerchantId) merchantId = settings.phonepeMerchantId.trim();
      if (settings?.phonepeSaltKey && !settings.phonepeSaltKey.includes("••")) {
        saltKey = settings.phonepeSaltKey.trim();
      }
      if (settings?.phonepeSaltIndex) saltIndex = settings.phonepeSaltIndex.trim();
      if (settings?.phonepeEnv === "UAT" || settings?.phonepeEnv === "PROD") {
        env = settings.phonepeEnv;
      }
      if (settings?.phonepeApiVersion === "V1" || settings?.phonepeApiVersion === "V2") {
        apiVersion = settings.phonepeApiVersion;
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
    apiVersion,
    isConfigured,
  };
}

async function getPhonePeV2Token(creds: PhonePeCredentials): Promise<string> {
  const tokenUrl =
    creds.env === "UAT"
      ? "https://api-preprod.phonepe.com/apis/apphub/v1/oauth/token"
      : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";

  const body = new URLSearchParams({
    client_id: creds.merchantId,
    client_secret: creds.saltKey,
    client_version: creds.saltIndex || "1",
    grant_type: "client_credentials",
  });

  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.message || `PhonePe v2 OAuth token failed (HTTP ${res.status}).`);
  }
  return String(data.access_token);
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
      message: "PhonePe API credentials are not configured in Admin Settings.",
    };
  }

  const cleanTxnId = params.merchantTransactionId.slice(0, 34);
  const amountInt = Math.round(params.amountPaise);

  if (creds.apiVersion === "V2") {
    try {
      const accessToken = await getPhonePeV2Token(creds);
      const payUrl =
        creds.env === "UAT"
          ? "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/pay"
          : "https://api.phonepe.com/apis/pg/checkout/v2/pay";

      const res = await fetch(payUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          merchantOrderId: cleanTxnId,
          amount: amountInt,
          expireAfter: 1200,
          paymentFlow: {
            type: "PG_CHECKOUT",
            message: "Elite Study Zone Seat Reservation",
            merchantUrls: {
              redirectUrl: params.redirectUrl,
            },
          },
        }),
        cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));
      const redirectUrl = data?.redirectUrl || data?.data?.redirectUrl;
      if (res.ok && redirectUrl) {
        return {
          success: true,
          redirectUrl,
          message: "PhonePe v2 checkout initialized.",
          raw: data,
        };
      }
      return {
        success: false,
        message: data?.message || `PhonePe v2 checkout failed (HTTP ${res.status}).`,
        raw: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : "PhonePe v2 initialization error.",
      };
    }
  }

  // Legacy PG v1 (/pg/v1/pay)
  const payload = {
    merchantId: creds.merchantId,
    merchantTransactionId: cleanTxnId,
    merchantUserId: params.merchantUserId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36) || "ESZUSER1",
    amount: amountInt,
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

  const v1Base =
    creds.env === "UAT"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/hermes";

  const res = await fetch(`${v1Base}/pg/v1/pay`, {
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
      message: "PhonePe v1 checkout initialized.",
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

  if (creds.apiVersion === "V2") {
    try {
      const accessToken = await getPhonePeV2Token(creds);
      const statusUrl =
        creds.env === "UAT"
          ? `https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/order/${encodeURIComponent(cleanTxnId)}/status?details=false`
          : `https://api.phonepe.com/apis/pg/checkout/v2/order/${encodeURIComponent(cleanTxnId)}/status?details=false`;

      const res = await fetch(statusUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
        cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));
      const isPaid = Boolean(res.ok && data?.state === "COMPLETED");
      const latestTxn = data?.paymentDetails?.[0]?.transactionId || data?.orderId || cleanTxnId;

      return {
        success: res.ok,
        paid: isPaid,
        transactionId: latestTxn,
        amountPaise: data?.amount,
        message: data?.state || (isPaid ? "Payment verified." : "Payment not completed."),
        raw: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        paid: false,
        message: err instanceof Error ? err.message : "PhonePe v2 status check error.",
      };
    }
  }

  // Legacy PG v1 Status Check
  const path = `/pg/v1/status/${creds.merchantId}/${cleanTxnId}`;
  const sha256 = crypto
    .createHash("sha256")
    .update(path + creds.saltKey)
    .digest("hex");
  const xVerify = `${sha256}###${creds.saltIndex}`;

  const v1Base =
    creds.env === "UAT"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/hermes";

  const res = await fetch(`${v1Base}${path}`, {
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
