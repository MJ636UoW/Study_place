export interface StripeCredentials {
  publishableKey: string;
  secretKey: string;
  isConfigured: boolean;
}

/**
 * Resolves active Stripe credentials from MongoDB AdminSettings or environment variables.
 */
export async function getActiveStripeCredentials(): Promise<StripeCredentials> {
  let publishableKey = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || process.env.STRIPE_PUBLISHABLE_KEY || "").trim();
  let secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();

  try {
    const { isMongoAvailable } = await import("@/lib/hybridDb");
    if (await isMongoAvailable()) {
      const { AdminSettings } = await import("@/models/AdminSettings");
      const settings = await AdminSettings.findOne()
        .select("stripePublishableKey stripeSecretKey")
        .lean();
      if (settings?.stripePublishableKey) {
        publishableKey = settings.stripePublishableKey.trim();
      }
      if (settings?.stripeSecretKey && !settings.stripeSecretKey.includes("••")) {
        secretKey = settings.stripeSecretKey.trim();
      }
    }
  } catch {
    // fallback to env
  }

  const isConfigured = Boolean(
    secretKey &&
      (secretKey.startsWith("sk_live_") || secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_live_") || secretKey.startsWith("rk_test_")) &&
      !secretKey.includes("placeholder") &&
      secretKey.length > 15
  );

  return {
    publishableKey,
    secretKey,
    isConfigured,
  };
}

/**
 * Creates a hosted Stripe Checkout Session via official REST API (zero SDK bundle overhead).
 */
export async function createStripeCheckoutSession(params: {
  bookingRef: string;
  amountPaise: number;
  seatLabel: string;
  durationLabel?: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{
  success: boolean;
  sessionId?: string;
  redirectUrl?: string;
  message: string;
}> {
  const creds = await getActiveStripeCredentials();
  if (!creds.isConfigured) {
    return {
      success: false,
      message: "Stripe API keys (sk_live_... or sk_test_...) are not configured in Admin Settings.",
    };
  }

  if (params.amountPaise < 5000) {
    return {
      success: false,
      message: "Stripe INR checkout requires a minimum amount of ₹50.00.",
    };
  }

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", params.successUrl);
  form.set("cancel_url", params.cancelUrl);
  form.set("client_reference_id", params.bookingRef);
  form.set("metadata[bookingRef]", params.bookingRef);
  if (params.customerEmail && params.customerEmail.includes("@")) {
    form.set("customer_email", params.customerEmail);
  }
  form.set("line_items[0][price_data][currency]", "inr");
  form.set("line_items[0][price_data][unit_amount]", String(Math.round(params.amountPaise)));
  form.set(
    "line_items[0][price_data][product_data][name]",
    `Elite Study Zone — ${params.seatLabel}`
  );
  if (params.durationLabel) {
    form.set("line_items[0][price_data][product_data][description]", params.durationLabel);
  }
  form.set("line_items[0][quantity]", "1");

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.url) {
      return {
        success: false,
        message: data?.error?.message || "Stripe could not initialize Checkout Session.",
      };
    }

    return {
      success: true,
      sessionId: data.id,
      redirectUrl: data.url,
      message: "Stripe Checkout Session created.",
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : "Stripe request failed.",
    };
  }
}

/**
 * Verifies a Stripe Checkout Session directly with Stripe servers (never trusts redirect alone).
 */
export async function retrieveStripeCheckoutSession(sessionId: string): Promise<{
  paid: boolean;
  bookingRef?: string;
  paymentIntentId?: string;
  message: string;
}> {
  const creds = await getActiveStripeCredentials();
  if (!creds.isConfigured) {
    return { paid: false, message: "Stripe not configured." };
  }

  try {
    const res = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${creds.secretKey}`,
        },
        cache: "no-store",
      }
    );

    const data = await res.json().catch(() => ({}));
    const paid = res.ok && data?.payment_status === "paid";
    const bookingRef = data?.client_reference_id || data?.metadata?.bookingRef;
    const paymentIntentId = typeof data?.payment_intent === "string" ? data.payment_intent : data?.id;

    return {
      paid,
      bookingRef,
      paymentIntentId,
      message: paid ? "Stripe payment confirmed." : data?.error?.message || "Payment not completed.",
    };
  } catch (err: unknown) {
    return {
      paid: false,
      message: err instanceof Error ? err.message : "Stripe verification failed.",
    };
  }
}
