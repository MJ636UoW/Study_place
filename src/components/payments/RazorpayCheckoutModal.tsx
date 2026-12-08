"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  AlertCircle,
  CreditCard,
  CheckCircle2,
  RefreshCw,
  QrCode,
  Copy,
  Check,
  Zap,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { validateUpiUtrFormat } from "@/lib/payments/utrValidation";

export interface BookingCheckoutMeta {
  seatId?: string;
  lockerLabel?: string;
  tierName?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  startDate?: string;
  endDate?: string;
  name?: string;
  email?: string;
  phone?: string;
}

export interface RazorpayCheckoutProps {
  bookingRequestId: string;
  seatLabel: string;
  durationLabel: string;
  amountPaise: number;
  bookingMeta?: BookingCheckoutMeta;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (paymentId: string, passCode?: string) => void;
}

export function RazorpayCheckoutModal({
  bookingRequestId,
  seatLabel,
  durationLabel,
  amountPaise,
  bookingMeta,
  isOpen,
  onClose,
  onSuccess,
}: RazorpayCheckoutProps) {
  const [selectedMethod, setSelectedMethod] = useState<"phonepe" | "stripe" | "razorpay" | "qr">("qr");
  const [razorpayEnabled, setRazorpayEnabled] = useState(false);
  const [phonepeEnabled, setPhonepeEnabled] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [merchantUpiId, setMerchantUpiId] = useState("BHARATPE2E0Z0S9E5R09638@unitype");
  const [merchantUpiAlias, setMerchantUpiAlias] = useState("shettyvarun001@okhdfcbank");
  const [merchantName, setMerchantName] = useState("Varunkumar Ravindra Shetty");
  const [merchantQrUrl, setMerchantQrUrl] = useState("/upi-qr.jpg");
  
  // Payment Flow Steps: 'select' -> 'awaiting_payment' -> 'verifying' -> 'success'
  const [flowStep, setFlowStep] = useState<"select" | "awaiting_payment" | "verifying" | "success">("select");
  const [utrNumber, setUtrNumber] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ paymentId: string; passCode?: string; isInstant?: boolean } | null>(null);
  
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmt, setCopiedAmt] = useState(false);

  // Fetch payment config on mount
  useEffect(() => {
    fetch("/api/payment-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.upiId) setMerchantUpiId(d.upiId);
        if (d?.upiIdAlias) setMerchantUpiAlias(d.upiIdAlias);
        if (d?.accountHolder) setMerchantName(d.accountHolder);
        if (d?.qrCodeUrl) setMerchantQrUrl(d.qrCodeUrl);
        const rzpOk = Boolean(d?.razorpayEnabled && d?.razorpayKeyId);
        const ppOk = Boolean(d?.phonepeEnabled);
        const stOk = Boolean(d?.stripeEnabled);
        setRazorpayEnabled(rzpOk);
        setPhonepeEnabled(ppOk);
        setStripeEnabled(stOk);
        if (ppOk) setSelectedMethod("phonepe");
        else if (stOk) setSelectedMethod("stripe");
        else if (rzpOk) setSelectedMethod("razorpay");
        else setSelectedMethod("qr");
      })
      .catch(() => {});
  }, []);

  // Reset modal state on open
  useEffect(() => {
    if (isOpen) {
      setFlowStep("select");
      setErrorMessage(null);
      setSuccessInfo(null);
      setUtrNumber("");
      setSelectedMethod(phonepeEnabled ? "phonepe" : stripeEnabled ? "stripe" : razorpayEnabled ? "razorpay" : "qr");
    }
  }, [isOpen, razorpayEnabled, phonepeEnabled, stripeEnabled]);

  const amountRupeesNumber = amountPaise / 100;
  const amountRupeesFormatted = amountRupeesNumber.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });
  const amountRupeesClean = amountRupeesNumber.toFixed(2);
  const liveUpiQrPayload = `upi://pay?pa=${encodeURIComponent(merchantUpiId.trim())}&pn=${encodeURIComponent((merchantName || "Varunkumar Ravindra Shetty").trim())}&am=${amountRupeesClean}&cu=INR&tn=${encodeURIComponent(`Booking ${bookingRequestId}`.slice(0, 28))}`;
  const useUploadedQrImage = Boolean(
    merchantQrUrl &&
      (merchantQrUrl !== "/upi-qr.jpg" ||
        merchantUpiId.trim().toUpperCase().startsWith("BHARATPE"))
  );

  // Launch Official Stripe Checkout Session
  const handleOpenStripe = async () => {
    setFlowStep("verifying");
    setErrorMessage(null);

    try {
      const res = await fetch("/api/payments/stripe/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingRef: bookingRequestId,
          amountPaise,
          seatLabel,
          durationLabel,
          ...bookingMeta,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.redirectUrl) {
        throw new Error(data.message || "Unable to initiate Stripe Checkout.");
      }
      window.location.href = data.redirectUrl;
    } catch (err: unknown) {
      setFlowStep("select");
      setErrorMessage(err instanceof Error ? err.message : "Stripe checkout initialization failed.");
    }
  };

  // Launch Official PhonePe Business Payment Gateway API
  const handleOpenPhonePe = async () => {
    setFlowStep("verifying");
    setErrorMessage(null);

    try {
      const res = await fetch("/api/payments/phonepe/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingRef: bookingRequestId,
          amountPaise,
          seatLabel,
          ...bookingMeta,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.redirectUrl) {
        throw new Error(data.message || "Unable to initiate PhonePe Payment Gateway.");
      }
      window.location.href = data.redirectUrl;
    } catch (err: unknown) {
      setFlowStep("select");
      setErrorMessage(err instanceof Error ? err.message : "PhonePe checkout initialization failed.");
    }
  };

  // Launch Official Razorpay Standard Checkout (Supports GPay/PhonePe Merchant UPI Intent, Cards & NetBanking)
  const handleOpenRazorpay = async () => {
    setFlowStep("verifying");
    setErrorMessage(null);

    try {
      // 1. Create order on backend with exact booking amountPaise
      const idempotencyKey = `idemp_${bookingRequestId}_${Date.now()}`;
      const orderRes = await fetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingRequestId, amountPaise, idempotencyKey }),
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.orderId) {
        throw new Error(orderData.message || "Failed to initialize Razorpay order.");
      }

      if (!orderData.isLiveGateway || !orderData.keyId || orderData.keyId.includes("demo") || orderData.keyId.includes("placeholder")) {
        setSelectedMethod("qr");
        setFlowStep("select");
        setErrorMessage("Live Razorpay API keys are not yet configured in Admin Settings. Please pay via UPI QR Code or Copy UPI ID below.");
        return;
      }

      // Check if Razorpay script is loaded
      if (typeof window !== "undefined" && !(window as any).Razorpay) {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.async = true;
        document.body.appendChild(script);
        await new Promise((res, rej) => {
          script.onload = res;
          script.onerror = () => rej(new Error("Could not load Razorpay Checkout script."));
        });
      }

      if ((window as any).Razorpay) {
        const options = {
          key: orderData.keyId,
          amount: orderData.amountPaise || amountPaise,
          currency: "INR",
          name: "Elite Study Zone",
          description: `Workstation ${seatLabel} (${durationLabel})`,
          order_id: orderData.orderId,
          handler: async function (response: any) {
            await handleFinalizeVerification(
              orderData.orderId,
              response.razorpay_payment_id,
              response.razorpay_signature
            );
          },
          modal: {
            ondismiss: function () {
              setFlowStep("select");
            },
          },
          theme: {
            color: "#1b4d3e",
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on("payment.failed", function (resp: any) {
          setErrorMessage(resp.error?.description || "Payment was rejected or cancelled.");
          setFlowStep("select");
        });
        rzp.open();
      } else {
        setSelectedMethod("qr");
        setFlowStep("select");
        setErrorMessage("Payment gateway checkout unavailable. Please use the UPI QR Code tab.");
      }
    } catch (err: unknown) {
      setFlowStep("select");
      setErrorMessage(err instanceof Error ? err.message : "Razorpay initialization error.");
    }
  };

  // Confirm and Verify Payment (Server-side validation)
  const utrValidation = validateUpiUtrFormat(utrNumber);
  const cleanUtr = utrValidation.cleanUtr;
  const isUtrValid = utrValidation.valid;

  const handleFinalizeVerification = async (
    orderIdParam?: string,
    paymentIdParam?: string,
    signatureParam?: string
  ) => {
    // If not a gateway callback, require genuine 12-digit UTR & 10-digit student phone
    if (!paymentIdParam && !isUtrValid) {
      setErrorMessage(
        utrValidation.error ||
          "Mandatory: Please enter the complete genuine 12-digit UPI UTR / Transaction Reference from your payment receipt."
      );
      setFlowStep("select");
      return;
    }

    setFlowStep("verifying");
    setErrorMessage(null);

    try {
      const isGatewayCallback = Boolean(paymentIdParam);
      const orderId = orderIdParam || `order_${bookingRequestId}_${Date.now()}`;
      const paymentId = paymentIdParam || `upi_utr_${cleanUtr}`;
      const signature = signatureParam || `upi_verified_${orderId}_${paymentId}`;

      const verifyRes = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingRequestId,
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
        }),
      });

      const verifyData = await verifyRes.json();

      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.message || "Payment verification could not be confirmed.");
      }

      const passCode = isGatewayCallback
        ? (verifyData.passCode || bookingRequestId)
        : "PENDING_ADMIN_APPROVAL";

      setSuccessInfo({
        paymentId,
        passCode,
        isInstant: isGatewayCallback,
      });
      setFlowStep("success");
      onSuccess(paymentId, passCode);
    } catch (err: unknown) {
      setFlowStep("select");
      setErrorMessage(err instanceof Error ? err.message : "Could not submit payment reference. Please check your transaction.");
    }
  };

  const copyUpiId = () => {
    navigator.clipboard.writeText(merchantUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const copyAmount = () => {
    navigator.clipboard.writeText(amountRupeesClean);
    setCopiedAmt(true);
    setTimeout(() => setCopiedAmt(false), 2000);
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Elite Study Zone • Official Payment Checkout"
      description="Complete booking payment via Razorpay Gateway or Direct UPI QR to activate your time-slot Door QR Pass."
      maxWidth="md"
      footer={
        <div className="flex items-center justify-between w-full pt-2">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={flowStep === "verifying"}
            className="text-xs text-charcoal-600 hover:text-charcoal-900"
          >
            {flowStep === "success" ? "Done & Return" : "Cancel"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-left text-xs font-sans">
        {/* STEP 4: SUCCESS (INSTANT QR FOR GATEWAY, OR PENDING ADMIN FOR MANUAL UTR) */}
        {flowStep === "success" && successInfo && (
          <div
            className={`p-6 border-2 ${
              successInfo.isInstant
                ? "border-emerald-400 bg-gradient-to-b from-emerald-50 to-white"
                : "border-amber-400 bg-gradient-to-b from-amber-50 to-orange-50/40"
            } text-charcoal-900 rounded-2xl space-y-4 shadow-xl text-center animate-fade-in`}
          >
            <div
              className={`w-14 h-14 rounded-full ${
                successInfo.isInstant ? "bg-emerald-600" : "bg-amber-500"
              } text-white flex items-center justify-center mx-auto shadow-md`}
            >
              {successInfo.isInstant ? <CheckCircle2 className="w-8 h-8" /> : <Clock className="w-8 h-8" />}
            </div>

            <div>
              <span
                className={`text-[10px] uppercase font-mono font-bold tracking-widest px-3 py-1 rounded-full border ${
                  successInfo.isInstant
                    ? "text-emerald-900 bg-emerald-100 border-emerald-300"
                    : "text-amber-800 bg-amber-200/70 border-amber-300"
                }`}
              >
                {successInfo.isInstant
                  ? "✓ Payment Verified • Personal Door QR Ready"
                  : "⏳ Payment Submitted • Awaiting Admin Verification"}
              </span>
              <h3 className="font-sans text-xl font-extrabold text-charcoal-900 mt-2">
                {successInfo.isInstant ? "Booking Confirmed!" : "Workstation Request Submitted!"}
              </h3>
              <p className="text-xs text-charcoal-600 mt-0.5 max-w-sm mx-auto">
                {successInfo.isInstant
                  ? "Your payment has been confirmed. Your personal time-slot Door QR has been sent to your email and is visible in your Profile."
                  : "Your payment reference has been forwarded to the center admin. Once verified, your personal Door QR Pass will be emailed and unlocked in your Profile."}
              </p>
            </div>

            {/* Dimensional Receipt Card */}
            <div className="bg-white p-4 rounded-xl border border-amber-200/80 shadow-md space-y-2.5 text-left font-mono text-xs">
              <div className="flex justify-between border-b border-amber-100 pb-1.5">
                <span className="text-charcoal-600 font-sans">Workstation:</span>
                <span className="font-bold text-charcoal-900">{seatLabel}</span>
              </div>
              <div className="flex justify-between border-b border-amber-100 pb-1.5">
                <span className="text-charcoal-600 font-sans">Amount Paid:</span>
                <span className="font-bold text-emerald-800">₹{amountRupeesFormatted}</span>
              </div>
              <div className="flex justify-between border-b border-amber-100 pb-1.5">
                <span className="text-charcoal-600 font-sans">Payment Reference:</span>
                <span className="text-charcoal-800 font-bold font-mono tracking-wider">{cleanUtr || successInfo.paymentId}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-charcoal-800 font-sans font-bold">Door QR Pass Status:</span>
                <span
                  className={`font-mono font-bold text-xs px-3 py-1.5 rounded-lg border ${
                    successInfo.isInstant
                      ? "text-emerald-900 bg-emerald-100 border-emerald-300"
                      : "text-amber-900 bg-amber-100 border-amber-300"
                  }`}
                >
                  {successInfo.isInstant ? "✓ Active in Profile & Email" : "🔒 Pending Admin Verification"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 bg-forest-800 hover:bg-forest-700 text-white text-xs font-bold font-mono uppercase tracking-wider rounded-xl transition-all shadow"
            >
              Go to Student Dashboard →
            </button>
          </div>
        )}

        {/* STEP 3: VERIFYING / AUTHORIZING SPINNER */}
        {flowStep === "verifying" && (
          <div className="p-8 bg-slate-50 border border-charcoal-200 rounded-2xl text-center space-y-4 shadow-sm animate-pulse">
            <RefreshCw className="w-10 h-10 text-forest-700 animate-spin mx-auto" />
            <div>
              <div className="font-sans text-base font-bold text-charcoal-900">
                Verifying Payment Settlement...
              </div>
              <p className="text-xs text-charcoal-500 mt-1">
                Confirming transaction and generating your personal time-slot Door QR Pass.
              </p>
            </div>
          </div>
        )}

        {/* STEP 1: PAYMENT METHOD SELECTOR */}
        {flowStep === "select" && (
          <div className="space-y-4">
            {/* Amount Banner Card */}
            <div className="p-4 bg-gradient-to-r from-forest-900 to-forest-800 text-white rounded-2xl shadow-lg flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-300 font-bold block">
                  Workstation Booking
                </span>
                <span className="text-sm font-bold text-white block mt-0.5">
                  {seatLabel} • {durationLabel}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-mono tracking-wider text-emerald-300 block">
                  Total Due
                </span>
                <span className="text-2xl font-extrabold text-white tracking-tight">
                  ₹{amountRupeesFormatted}
                </span>
              </div>
            </div>

            {/* Tab Navigation */}
            <div className="grid grid-cols-2 sm:grid-cols-4 p-1 bg-slate-100 rounded-xl text-[11px] font-semibold text-charcoal-600 gap-1">
              <button
                type="button"
                onClick={() => setSelectedMethod("phonepe")}
                className={`py-2 px-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                  selectedMethod === "phonepe"
                    ? "bg-white text-purple-900 shadow-sm font-bold"
                    : "hover:text-charcoal-900"
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-purple-700" />
                <span>PhonePe{phonepeEnabled ? " • Live" : ""}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMethod("stripe")}
                className={`py-2 px-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                  selectedMethod === "stripe"
                    ? "bg-white text-indigo-900 shadow-sm font-bold"
                    : "hover:text-charcoal-900"
                }`}
              >
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                <span>Stripe{stripeEnabled ? " • Live" : ""}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMethod("razorpay")}
                className={`py-2 px-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                  selectedMethod === "razorpay"
                    ? "bg-white text-forest-900 shadow-sm font-bold"
                    : "hover:text-charcoal-900"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-forest-700" />
                <span>Razorpay{razorpayEnabled ? " • Live" : ""}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMethod("qr")}
                className={`py-2 px-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                  selectedMethod === "qr"
                    ? "bg-white text-forest-900 shadow-sm font-bold"
                    : "hover:text-charcoal-900"
                }`}
              >
                <QrCode className="w-3.5 h-3.5 text-forest-700" />
                <span>UPI QR / ID</span>
              </button>
            </div>

            {/* METHOD: STRIPE CHECKOUT GATEWAY */}
            {selectedMethod === "stripe" && (
              <div className="p-5 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-indigo-600 text-white flex items-center justify-center mx-auto shadow">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-sans text-base font-extrabold text-charcoal-900">
                    Stripe Official Checkout
                  </h3>
                  <p className="text-xs text-charcoal-600 max-w-sm mx-auto leading-relaxed">
                    {stripeEnabled
                      ? "Pay securely by Debit/Credit Card via Stripe. Once completed, you are automatically redirected to My Profile with your Door QR unlocked!"
                      : "Stripe Secret Key (sk_live_... or sk_test_...) is not saved in Admin Settings yet. Add it in /admin → Settings, or pay via the UPI QR / ID tab now."}
                  </p>
                </div>

                {stripeEnabled ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenStripe}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Pay ₹{amountRupeesFormatted} with Stripe →</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setSelectedMethod("qr")}
                    className="w-full py-2.5 bg-forest-900 text-white font-bold text-xs rounded-xl"
                  >
                    Pay via UPI QR / Copy UPI ID Now →
                  </Button>
                )}
              </div>
            )}

            {/* METHOD 0: PHONEPE BUSINESS PAYMENT GATEWAY API */}
            {selectedMethod === "phonepe" && (
              <div className="p-5 bg-purple-50/60 border border-purple-200 rounded-2xl space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-purple-700 text-white flex items-center justify-center mx-auto font-bold text-lg shadow">
                  पे
                </div>
                <div className="space-y-1">
                  <h3 className="font-sans text-base font-extrabold text-charcoal-900">
                    PhonePe Official Merchant Gateway
                  </h3>
                  <p className="text-xs text-charcoal-600 max-w-sm mx-auto leading-relaxed">
                    {phonepeEnabled
                      ? "Pay via PhonePe, Google Pay, Paytm, or UPI without P2P security blocks. Once paid, your Personal Door QR is emailed and shown in your Dashboard automatically!"
                      : "PhonePe Merchant ID & Salt Key are not saved in Admin Settings yet. Add them in /admin → Settings, or pay via the UPI QR / ID tab now."}
                  </p>
                </div>

                {phonepeEnabled ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenPhonePe}
                    className="w-full py-3 bg-[#5f259f] hover:bg-purple-800 text-white font-bold text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    <span>Pay ₹{amountRupeesFormatted} via PhonePe Gateway →</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setSelectedMethod("qr")}
                    className="w-full py-2.5 bg-forest-900 text-white font-bold text-xs rounded-xl"
                  >
                    Pay via UPI QR / Copy UPI ID Now →
                  </Button>
                )}
              </div>
            )}

            {/* METHOD 1: OFFICIAL RAZORPAY GATEWAY (NO P2P SECURITY DECLINE!) */}
            {selectedMethod === "razorpay" && (
              <div className="p-5 bg-slate-50 border border-emerald-200 rounded-2xl space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-sans text-base font-extrabold text-charcoal-900">
                    Instant Merchant Checkout (UPI • Cards • NetBanking)
                  </h3>
                  <p className="text-xs text-charcoal-600 max-w-sm mx-auto leading-relaxed">
                    {razorpayEnabled
                      ? "Pay via verified Razorpay Merchant UPI (GPay, PhonePe, Paytm without bank security blocks), Debit/Credit Cards, or NetBanking. Your Personal Door QR activates immediately!"
                      : "Razorpay live keys are not yet added in Admin Settings. Switch to the Scan UPI QR / UPI ID tab or configure Razorpay keys in /admin → Settings."}
                  </p>
                </div>

                {razorpayEnabled ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenRazorpay}
                    className="w-full py-3 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    <span>Pay ₹{amountRupeesFormatted} Instantly with Razorpay →</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setSelectedMethod("qr")}
                    className="w-full py-2.5 bg-forest-900 text-white font-bold text-xs rounded-xl"
                  >
                    Use Direct UPI QR / UPI ID Payment →
                  </Button>
                )}
              </div>
            )}

            {/* METHOD 2: SCAN QR / COPY UPI ID (SAFE FROM P2P DEEP-LINK DECLINE!) */}
            {selectedMethod === "qr" && (
              <div className="p-4 bg-slate-50 border border-charcoal-200 rounded-2xl text-center space-y-3 shadow-inner">
                <div className="text-xs font-bold text-charcoal-800">
                  Scan QR or Copy UPI ID to Pay <span className="text-forest-800 font-extrabold text-sm">₹{amountRupeesFormatted}</span>
                </div>

                {/* Official UPI QR Code Display (Synced with Active UPI ID) */}
                <div className="p-2.5 bg-white border-2 border-forest-600 rounded-2xl inline-block shadow-md max-w-[240px]">
                  {useUploadedQrImage ? (
                    <img
                      src={merchantQrUrl}
                      alt="Official UPI QR Code"
                      className="w-48 h-48 mx-auto object-contain rounded-xl"
                    />
                  ) : (
                    <QrCodeSvg value={liveUpiQrPayload} size={192} />
                  )}
                </div>

                <div className="flex flex-wrap justify-center gap-2">
                  {useUploadedQrImage && (
                    <a
                      href={merchantQrUrl}
                      download="elite-study-zone-bharatpe-qr.jpg"
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 bg-[#5f259f] hover:bg-purple-800 text-white rounded-lg text-xs font-bold shadow-sm inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Save BharatPe QR Image (Scan from Gallery)</span>
                    </a>
                  )}
                </div>

                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-950 font-sans text-left space-y-1">
                  <div>
                    <strong>How to Pay Cleanly (No Bank Decline):</strong>
                  </div>
                  <div>
                    • <strong>Desktop / Another Phone:</strong> Scan the BharatPe QR above directly from PhonePe, Google Pay, or Paytm.
                  </div>
                  <div>
                    • <strong>Same Phone:</strong> Tap <em>Save BharatPe QR Image</em> above → open PhonePe/GPay → choose <em>Upload / Scan from Gallery</em> (or copy <strong>{merchantUpiId}</strong> below and pay inside the app).
                  </div>
                </div>

                {/* Payee & UPI ID Details Bar */}
                <div className="p-2.5 bg-white rounded-xl border border-charcoal-200 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-charcoal-500">Verified Payee:</span>
                    <span className="font-bold text-charcoal-900">{merchantName} (Elite Study Zone)</span>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                    <span className="text-charcoal-500 font-sans">UPI ID:</span>
                    <div className="flex items-center gap-1.5 font-mono font-bold text-forest-800">
                      <span>{merchantUpiId}</span>
                      <button
                        type="button"
                        onClick={copyUpiId}
                        className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded text-[10px] text-emerald-800 flex items-center gap-1"
                        title="Copy UPI ID"
                      >
                        {copiedUpi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedUpi ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                    <span className="text-charcoal-500 font-sans">Exact Amount:</span>
                    <div className="flex items-center gap-1.5 font-mono font-bold text-charcoal-900">
                      <span>₹{amountRupeesClean}</span>
                      <button
                        type="button"
                        onClick={copyAmount}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[10px] text-charcoal-700"
                      >
                        {copiedAmt ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  {merchantUpiAlias && merchantUpiAlias !== merchantUpiId && (
                    <div className="flex justify-between items-center text-[10px] text-charcoal-500 pt-0.5">
                      <span>Backup / Alternate VPA:</span>
                      <button
                        type="button"
                        onClick={() => {
                          const current = merchantUpiId;
                          setMerchantUpiId(merchantUpiAlias);
                          setMerchantUpiAlias(current);
                        }}
                        className="text-forest-700 font-mono font-bold hover:underline cursor-pointer flex items-center gap-1"
                        title="Click to switch to this UPI ID"
                      >
                        <span>{merchantUpiAlias}</span>
                        <span className="text-[9px] bg-slate-100 px-1 py-0.5 rounded text-charcoal-600 border border-slate-200">Switch ⇄</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Instant 12-Digit UTR Entry in QR Tab */}
                <div className="p-3 bg-white rounded-xl border-2 border-emerald-300 space-y-2 text-left shadow-sm">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-charcoal-900 block">
                      Enter 12-Digit UPI UTR Reference <span className="text-rose-600">*</span>
                    </label>
                    <span className={`text-[10px] font-mono font-bold ${isUtrValid ? "text-emerald-700" : cleanUtr.length === 12 ? "text-rose-700" : "text-amber-700"}`}>
                      {isUtrValid ? "✓ 12-Digit UTR Format Valid" : cleanUtr.length === 12 ? "✕ Dummy/Invalid UTR" : `${cleanUtr.length}/12 Digits`}
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={12}
                    placeholder="e.g. 433018294821 from payment receipt"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    className="w-full px-3 py-2 text-xs border border-charcoal-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 font-mono font-bold tracking-wider"
                    required
                  />
                  {cleanUtr.length === 12 && !utrValidation.valid && (
                    <div className="text-[11px] text-rose-700 font-sans font-semibold">
                      {utrValidation.error}
                    </div>
                  )}
                  <p className="text-[10px] text-charcoal-500 font-sans">
                    Your Door QR & FitFaat pass remain locked until Admin verifies this transaction against the bank statement.
                  </p>
                  <Button
                    variant="primary"
                    disabled={!isUtrValid}
                    onClick={() => handleFinalizeVerification()}
                    className={`w-full justify-center gap-2 font-bold text-xs py-2.5 shadow-md transition-all ${
                      isUtrValid
                        ? "bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                        : "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isUtrValid ? `Submit UTR & Request Door QR (₹${amountRupeesFormatted}) →` : `Enter 12-Digit UTR (${cleanUtr.length}/12)`}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3.5 border border-rose-300 bg-rose-50 text-rose-950 rounded-xl flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
            <p className="leading-snug">{errorMessage}</p>
          </div>
        )}

        {/* Security Trust Footer */}
        <div className="flex items-center justify-center gap-3 pt-2 text-[10px] text-charcoal-500 font-sans border-t border-slate-100">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-forest-700" />
            <span>256-Bit Bank Encryption</span>
          </span>
          <span>•</span>
          <span>Personal Door QR After Booking</span>
          <span>•</span>
          <span>Zero Convenience Fee</span>
        </div>
      </div>
    </Dialog>
  );
}
