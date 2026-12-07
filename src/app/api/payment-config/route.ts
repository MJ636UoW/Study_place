import { NextResponse } from "next/server";
import { isMongoAvailable } from "@/lib/hybridDb";
import { AdminSettings } from "@/models/AdminSettings";
import { RazorpayClient } from "@/lib/payments/razorpay";
import { getActivePhonePeCredentials } from "@/lib/payments/phonepe";
import { getActiveStripeCredentials } from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";

export async function GET() {
  const [creds, phonepeCreds, stripeCreds] = await Promise.all([
    RazorpayClient.getActiveCredentials(),
    getActivePhonePeCredentials(),
    getActiveStripeCredentials(),
  ]);

  try {
    const mongoOk = await isMongoAvailable();
    if (mongoOk) {
      const settings = await AdminSettings.findOne();
      if (settings) {
        const upiVal =
          settings.upiId && settings.upiId !== "elitestudyzone@okhdfcbank"
            ? settings.upiId
            : "BHARATPE2E0Z0S9E5R09638@unitype";
        return NextResponse.json({
          success: true,
          upiId: upiVal,
          upiIdAlias: "shettyvarun001@okhdfcbank",
          accountHolder:
            settings.accountHolder && settings.accountHolder !== "Elite Study Zone"
              ? settings.accountHolder
              : "Varunkumar Ravindra Shetty",
          accountNumber: settings.accountNumber || "50200084920192",
          ifscCode: settings.ifscCode || "HDFC0000123",
          qrCodeUrl: settings.qrCodeUrl || "/upi-qr.jpg",
          razorpayKeyId: creds.isConfigured ? creds.keyId : "",
          razorpayEnabled: creds.isConfigured,
          phonepeEnabled: phonepeCreds.isConfigured,
          stripePublishableKey: stripeCreds.isConfigured ? stripeCreds.publishableKey : "",
          stripeEnabled: stripeCreds.isConfigured,
        });
      }
    }
  } catch {
    // fallback
  }

  return NextResponse.json({
    success: true,
    upiId: "BHARATPE2E0Z0S9E5R09638@unitype",
    upiIdAlias: "shettyvarun001@okhdfcbank",
    accountHolder: "Varunkumar Ravindra Shetty",
    accountNumber: "50200084920192",
    ifscCode: "HDFC0000123",
    qrCodeUrl: "/upi-qr.jpg",
    razorpayKeyId: creds.isConfigured ? creds.keyId : "",
    razorpayEnabled: creds.isConfigured,
    phonepeEnabled: phonepeCreds.isConfigured,
    stripePublishableKey: stripeCreds.isConfigured ? stripeCreds.publishableKey : "",
    stripeEnabled: stripeCreds.isConfigured,
  });
}
