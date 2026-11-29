import { isMongoAvailable } from "./hybridDb";
import { AdminSettings } from "@/models/AdminSettings";

export interface WhatsAppDispatchResult {
  success: boolean;
  provider: "meta_cloud_api" | "direct_link" | "simulated";
  deepLink: string;
  messageId?: string;
  error?: string;
}

/**
 * Format raw phone input into valid international E.164 digits without "+"
 * e.g., "+91 98753 59327" -> "919875359327"
 */
export function formatWhatsAppNumber(rawPhone: string): string {
  let cleaned = (rawPhone || "").replace(/\D/g, "");
  // Default to India (91) if 10-digit mobile is provided
  if (cleaned.length === 10) {
    cleaned = "91" + cleaned;
  }
  return cleaned;
}

/**
 * Core WhatsApp Dispatcher:
 * Uses Meta WhatsApp Cloud API if configured in AdminSettings / env;
 * otherwise provides an immediate 1-click WhatsApp deep link.
 */
export async function sendWhatsAppMessage(params: {
  toPhone: string;
  message: string;
}): Promise<WhatsAppDispatchResult> {
  const { toPhone, message } = params;
  const cleanPhone = formatWhatsAppNumber(toPhone);

  const deepLink = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;

  if (!cleanPhone || cleanPhone.length < 10) {
    return {
      success: false,
      provider: "direct_link",
      deepLink,
      error: "Invalid phone number.",
    };
  }

  // Check database settings for Meta WhatsApp Cloud API credentials
  let phoneId = process.env.WHATSAPP_PHONE_ID || "";
  let accessToken = process.env.WHATSAPP_ACCESS_TOKEN || "";

  try {
    const mongoOk = await isMongoAvailable();
    if (mongoOk) {
      const settings = await AdminSettings.findOne();
      if (settings?.whatsappPhoneId) phoneId = settings.whatsappPhoneId;
      if (settings?.whatsappToken) accessToken = settings.whatsappToken;
    }
  } catch (err) {
    console.warn("[WhatsApp] Settings fetch fallback:", err);
  }

  // 1. If Meta Cloud API credentials exist, dispatch via Meta Graph API
  if (phoneId && accessToken) {
    try {
      const metaUrl = `https://graph.facebook.com/v21.0/${phoneId}/messages`;
      const response = await fetch(metaUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: cleanPhone,
          type: "text",
          text: {
            preview_url: true,
            body: message,
          },
        }),
      });

      const data = await response.json();
      if (response.ok && data?.messages?.[0]?.id) {
        console.log(`[WhatsApp] Meta API message sent to ${cleanPhone}:`, data.messages[0].id);
        return {
          success: true,
          provider: "meta_cloud_api",
          messageId: data.messages[0].id,
          deepLink,
        };
      } else {
        console.warn("[WhatsApp] Meta API non-fatal dispatch error:", data);
      }
    } catch (apiErr) {
      console.warn("[WhatsApp] Meta API fetch error:", apiErr);
    }
  }

  // 2. Fallback: Log and provide immediate 1-click WhatsApp URL
  console.log(`[WhatsApp] Dispatch recorded for ${cleanPhone}. 1-click Link: ${deepLink}`);
  return {
    success: true,
    provider: "direct_link",
    deepLink,
  };
}

/**
 * Send official WhatsApp message for Hourly Pass & Workstation Bookings
 */
export async function sendWhatsAppBookingPass(params: {
  phone: string;
  name: string;
  passCode: string;
  seatOrPass: string;
  slotOrDates: string;
  amountRupees?: string;
}): Promise<WhatsAppDispatchResult> {
  const { phone, name, passCode, seatOrPass, slotOrDates, amountRupees } = params;

  const text = 
`🏛️ *ELITE STUDY ZONE - Payment Successful & Door Key Issued*
Hello *${name || "Scholar"}*, your payment has been confirmed and workstation allocated!

🔑 *This is your Door Key (PIN):* *#${passCode}*
💺 *Workstation:* ${seatOrPass}
⏱️ *Active Time Slot / Dates:* ${slotOrDates}
${amountRupees ? `💳 *Amount Paid:* ₹${amountRupees}\n` : ""}\
📶 *Center Wi-Fi:* EliteStudy_5G
🔒 *Wi-Fi Password:* FocusQuiet2026
📍 *Location:* Amrut Nagar, Near Shreyas Cinema, Ghatkopar West, Mumbai

👉 *How to Enter & Exit:*
• Entry: Punch *#${passCode}* on the exterior digital door keypad to unlock.
• Exit: Press the green push-to-exit button inside next to the door.

Visit your Student Portal at https://elitestudyzone.in/dashboard to view your active pass. Have a focused study session!`;

  return sendWhatsAppMessage({ toPhone: phone, message: text });
}

/**
 * Send official WhatsApp message for New Scholar Registration
 */
export async function sendWhatsAppWelcome(params: {
  phone: string;
  name: string;
  email: string;
}): Promise<WhatsAppDispatchResult> {
  const { phone, name, email } = params;

  const text =
`🏛️ *Welcome to Elite Study Zone!*
Hello *${name}*, welcome to Mumbai's premier self-study space & focus hub.

📧 *Registered Email:* ${email}
📍 *Center Address:* Amrut Nagar, Near Shreyas Cinema, Ghatkopar West, Mumbai (400086)
⏱️ *Open Hours:* 07:00 AM – 11:00 PM Daily (24/7 for Dedicated Members)
🌐 *Student Portal:* https://elitestudyzone.in

Ready to study? Book your preferred workstation desk at https://elitestudyzone.in/book. Your 24/7 Smart Door Keypad PIN will be activated immediately upon payment confirmation!`;

  return sendWhatsAppMessage({ toPhone: phone, message: text });
}
