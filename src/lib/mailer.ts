import type { Transporter } from "nodemailer";
import { AdminSettings } from "@/models/AdminSettings";
import { describeQrPassValidity } from "@/lib/dateUtils";
import { generateQrPngBuffer } from "@/lib/qr/qrPng";
import { buildCanonicalQrVerifyUrl } from "@/lib/qr/qrToken";
import { formatSplitSessionsSummary, type SplitSession } from "@/lib/booking/splitSessions";

interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  cid?: string;
}

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
}

async function getTransporter(): Promise<{ transporter: Transporter | null; senderEmail: string }> {
  const nodemailer = (await import("nodemailer")).default;
  // 1. Check environment variables
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const envUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const envPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASS;

  if (host && envUser && envPass) {
    return {
      transporter: nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: envUser, pass: envPass },
        tls: { rejectUnauthorized: false },
      }),
      senderEmail: envUser,
    };
  }

  if (envUser && envPass) {
    return {
      transporter: nodemailer.createTransport({
        service: "gmail",
        auth: { user: envUser, pass: envPass },
        tls: { rejectUnauthorized: false },
      }),
      senderEmail: envUser,
    };
  }

  // 2. Check AdminSettings in MongoDB Atlas
  try {
    const { connectToDatabase } = await import("@/lib/mongodb");
    const connected = await connectToDatabase();
    if (connected) {
      const settings = await AdminSettings.findOne();
      const dbUser = settings?.gmailUser?.trim();
      const dbPass = settings?.gmailAppPass?.trim()?.replace(/\s+/g, "");
      if (dbUser && dbPass) {
        const isGmail = dbUser.toLowerCase().endsWith("@gmail.com");
        return {
          transporter: isGmail
            ? nodemailer.createTransport({
                service: "gmail",
                auth: { user: dbUser, pass: dbPass },
              })
            : nodemailer.createTransport({
                host: "smtp.hostinger.com",
                port: 465,
                secure: true,
                auth: { user: dbUser, pass: dbPass },
                tls: { rejectUnauthorized: false },
              }),
          senderEmail: dbUser,
        };
      }
    }
  } catch (err) {
    console.warn("Mailer settings query error:", err);
  }

  return { transporter: null, senderEmail: "noreply@elitestudyzone.in" };
}

export async function sendEmail({ to, subject, html, attachments }: SendEmailParams): Promise<{ success: boolean; previewUrl?: string }> {
  const { transporter: mailer, senderEmail } = await getTransporter();

  if (mailer) {
    try {
      const info = await mailer.sendMail({
        from: `"Elite Study Zone" <${senderEmail}>`,
        to,
        subject,
        html,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      });
      console.log("Email dispatched successfully to:", to, "MessageId:", info.messageId);
      return { success: true };
    } catch (err) {
      console.error("Failed to dispatch email via SMTP:", err);
      return { success: false };
    }
  }

  // If no SMTP configured yet, log clearly to console
  console.log(`\n======================================================`);
  console.log(`[EMAIL DISPATCH] To: ${to} | Subject: ${subject}`);
  console.log(`No active SMTP credentials found in Admin Settings or .env.`);
  console.log(`Configure your Gmail + Google App Password in /admin settings to deliver directly to inboxes.`);
  console.log(`======================================================\n`);
  return { success: true };
}

export async function sendWelcomeAccessEmail(params: {
  to: string;
  name: string;
  doorPin?: string;
  siteUrl?: string;
}) {
  const {
    to,
    name,
    siteUrl = "https://elitestudyzone.in",
  } = params;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
          .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #cbd5e1; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1); }
          .header { background: #0f172a; padding: 30px 24px; text-align: center; border-bottom: 4px solid #f59e0b; }
          .logo { color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; margin: 0; }
          .tagline { color: #94a3b8; font-size: 12px; margin-top: 6px; text-transform: uppercase; letter-spacing: 0.12em; }
          .content { padding: 36px 30px; }
          .welcome-title { font-size: 22px; font-weight: 700; color: #0f172a; margin-top: 0; margin-bottom: 8px; }
          .highlight-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin: 24px 0; }
          .feature-item { margin-bottom: 12px; font-size: 13px; line-height: 1.5; color: #334155; }
          .badge { display: inline-block; background: #0f172a; color: #f59e0b; font-weight: bold; font-size: 11px; border-radius: 4px; padding: 2px 8px; margin-right: 8px; }
          .cta-btn { display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 14px 34px; border-radius: 8px; font-size: 14px; font-weight: 700; text-decoration: none; margin: 10px 0; }
          .footer { background: #f8fafc; padding: 22px 28px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; line-height: 1.6; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 class="logo">Elite Study Zone</h1>
            <div class="tagline">Ghatkopar West &bull; 24/7 Smart Study Sanctuary</div>
          </div>
          <div class="content">
            <h2 class="welcome-title">Welcome to Elite Study Zone, ${name}!</h2>
            <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 20px 0;">
              Your scholar portal account has been activated successfully. We are excited to provide you with a peaceful, fully air-conditioned, distraction-free environment for your studies.
            </p>

            <div class="highlight-box">
              <div style="font-weight: 700; font-size: 14px; color: #0f172a; margin-bottom: 12px;">🌟 Sanctuary Amenities:</div>
              <div class="feature-item">
                <span class="badge">SECURITY</span>
                <strong>24/7 QR Code Door Scanner:</strong> Once your booking payment is verified, your time-slot QR Door Scanner activates automatically in your dashboard—no PIN codes needed.
              </div>
              <div class="feature-item">
                <span class="badge">CONNECTIVITY</span>
                <strong>High-Speed 5G Wi-Fi & Power:</strong> Dedicated universal 230V socket, USB fast charger, and high-speed fiber internet at every workstation.
              </div>
              <div class="feature-item" style="margin-bottom: 0;">
                <span class="badge">ATMOSPHERE</span>
                <strong>Ergonomic Focus:</strong> Ergonomic mesh seating, personal LED circadian desk light, and certified silent study zones (&lt; 35 dBA).
              </div>
            </div>

            <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 16px 20px; margin-bottom: 24px; font-size: 13px; color: #1e40af; text-align: center;">
              <div style="font-weight: 700; margin-bottom: 4px;">Ready to Book Your Study Station?</div>
              <div style="color: #3b82f6;">Select your preferred desk, choose your tenure (hourly flex, day pass, weekly or monthly), and your time-slot QR Door Scanner will unlock upon payment confirmation.</div>
            </div>

            <div style="text-align: center; margin: 28px 0;">
              <a href="${siteUrl}/book" class="cta-btn" target="_blank">Select Plan & Book Workstation &rarr;</a>
            </div>

            <p style="font-size: 12px; color: #64748b; text-align: center; margin: 0;">
              You can access your account anytime at <a href="${siteUrl}/login" style="color: #2563eb; text-decoration: underline;">${siteUrl}/login</a>.
            </p>
          </div>
          <div class="footer">
            <strong>Elite Study Zone</strong><br>
            Amrut Nagar, Near Shreyas Cinema, LBS Marg, Ghatkopar West, Mumbai 400086<br>
            Center Hours: 07:00 AM – 11:00 PM Daily (24/7 for Dedicated Members)<br>
            Helpline & WhatsApp: +91 93246 89280 / +91 99878 18182 &bull; info@elitestudyzone.in
          </div>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to,
    subject: `Welcome to Elite Study Zone, ${name}! Your Account is Ready`,
    html,
  });
}

export const sendWelcomeEmail = sendWelcomeAccessEmail;

export async function sendVerificationEmail(
  email: string,
  name: string,
  token: string,
  siteUrl: string
) {
  const confirmUrl = `${siteUrl}/api/auth/verify?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
          .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
          .header { background: #0f172a; padding: 26px; text-align: center; border-bottom: 3px solid #d97706; }
          .logo { color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin: 0; }
          .tagline { color: #94a3b8; font-size: 12px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.1em; }
          .content { padding: 32px 28px; }
          h2 { font-size: 20px; margin-top: 0; color: #0f172a; }
          p { font-size: 14px; line-height: 1.6; color: #475569; margin: 12px 0; }
          .btn { display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 13px 32px; border-radius: 8px; font-size: 14px; font-weight: 600; text-decoration: none; margin: 18px 0; border: 1px solid #334155; }
          .btn:hover { background-color: #1e293b; }
          .footer { background: #f8fafc; padding: 20px 28px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 class="logo">Elite Study Zone</h1>
            <div class="tagline">Premium 24/7 Air-Conditioned Study Sanctuary</div>
          </div>
          <div class="content">
            <h2>Welcome to Elite Study Zone, ${name}!</h2>
            <p>Your scholar registration has been received successfully.</p>

            <p>Please confirm your email address below to access your scholar dashboard and reserve your study workstation:</p>
            <div style="text-align: center;">
              <a href="${confirmUrl}" class="btn" target="_blank">Confirm Email & Open Dashboard &rarr;</a>
            </div>

            <p style="font-size: 12px; color: #64748b; margin-top: 20px;">Or copy and paste this verification URL in your browser:</p>
            <p style="word-break: break-all; font-family: monospace; font-size: 11px; background: #f1f5f9; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0; color: #334155;">
              ${confirmUrl}
            </p>
          </div>
          <div class="footer">
            Elite Study Zone &bull; Amrut Nagar, Near Shreyas Cinema, Ghatkopar West, Mumbai 400086<br>
            Contact: +91 93246 89280 / +91 99878 18182 &bull; Email: info@elitestudyzone.in
          </div>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: `Welcome to Elite Study Zone, ${name}! Confirm Your Scholar Email`,
    html,
  });
}

export async function sendBookingConfirmationEmail(params: {
  to: string;
  name: string;
  bookingRef: string;
  seatLabel: string;
  roomName?: string;
  timeSlotOrDuration: string;
  startDate: string;
  endDate?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  splitSessions?: SplitSession[];
  qrGeneratedAt?: Date | string;
  amountRupees: string;
  doorPin?: string;
  qrPassToken?: string;
  qrImageUrlOverride?: string;
  siteUrl?: string;
}) {
  const {
    to,
    name,
    bookingRef,
    seatLabel,
    roomName = "Main Study Sanctuary",
    timeSlotOrDuration,
    startDate,
    endDate,
    hours,
    startHour,
    dailySlot,
    splitSessions,
    qrGeneratedAt,
    amountRupees,
    qrPassToken,
    qrImageUrlOverride,
    siteUrl = "https://elitestudyzone.in",
  } = params;

  const slotDates = endDate && endDate !== startDate ? `${startDate} to ${endDate}` : startDate;
  const splitSummary = Array.isArray(splitSessions) && splitSessions.length > 0
    ? formatSplitSessionsSummary(splitSessions)
    : "";
  const qrValidity = describeQrPassValidity({
    startDate,
    endDate,
    hours,
    startHour,
    dailySlot: splitSummary ? `Split: ${splitSummary}` : dailySlot,
    generatedAt: qrGeneratedAt,
  });

  // Always embed the exact QR PNG inline via CID so Gmail renders it reliably on desktop & mobile
  // with zero broken links, while using the canonical /verify/ URL or FitFaat machine QR.
  const qrCid = "esz-qr-pass@elitestudyzone.in";
  const attachments: EmailAttachment[] = [];
  let qrImgSrc = "";
  const canonicalVerifyCode = qrPassToken || bookingRef;
  const verifyPageUrl = buildCanonicalQrVerifyUrl(canonicalVerifyCode, siteUrl);

  if (qrImageUrlOverride) {
    qrImgSrc = qrImageUrlOverride;
    try {
      const imgRes = await fetch(qrImageUrlOverride, { cache: "no-store" });
      if (imgRes.ok) {
        const imgBuf = Buffer.from(await imgRes.arrayBuffer());
        if (imgBuf.length > 100) {
          attachments.push({
            filename: `${bookingRef}-door-qr.png`,
            content: imgBuf,
            contentType: "image/png",
            cid: qrCid,
          });
          qrImgSrc = `cid:${qrCid}`;
        }
      }
    } catch {
      qrImgSrc = qrImageUrlOverride;
    }
  } else if (qrPassToken) {
    const pngBuf = generateQrPngBuffer(buildCanonicalQrVerifyUrl(qrPassToken, siteUrl), 8);
    attachments.push({
      filename: `${bookingRef}-door-qr.png`,
      content: pngBuf,
      contentType: "image/png",
      cid: qrCid,
    });
    qrImgSrc = `cid:${qrCid}`;
  }

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
          .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
          .header { background: #0f172a; padding: 26px; text-align: center; border-bottom: 3px solid #10b981; }
          .logo { color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin: 0; }
          .content { padding: 32px 28px; }
          .badge { display: inline-block; background: #ecfdf5; color: #047857; font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid #a7f3d0; margin-bottom: 12px; }
          .details-table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; }
          .details-table td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; }
          .details-table td.label { color: #64748b; font-weight: 500; width: 40%; }
          .details-table td.val { color: #0f172a; font-weight: 600; text-align: right; }
          .pin-card { background: #0f172a; color: #f8fafc; padding: 22px; border-radius: 10px; margin: 20px 0; text-align: center; border: 1px solid #334155; }
          .validity-box { background: #1e293b; border: 1px solid #10b981; border-radius: 8px; padding: 12px 14px; margin: 12px 0 16px 0; text-align: left; font-size: 12px; line-height: 1.6; color: #e2e8f0; }
          .footer { background: #f8fafc; padding: 20px 28px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 class="logo">Elite Study Zone</h1>
            <div style="color: #94a3b8; font-size: 12px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.1em;">Official Reservation & Tax Receipt</div>
          </div>
          <div class="content">
            <div style="text-align: center;">
              <span class="badge">&#10003; Payment Successful &bull; Personal QR Door Pass Ready</span>
            </div>
            <h2 style="font-size: 20px; margin: 12px 0 6px 0; color: #0f172a; text-align: center;">Payment Confirmed & Workstation Allocated, ${name}!</h2>
            <p style="font-size: 13px; text-align: center; color: #64748b; margin-bottom: 24px;">Booking Reference: <strong>${bookingRef}</strong></p>

            <div class="pin-card">
              <p style="margin: 0 0 10px 0; font-size: 11px; letter-spacing: 0.15em; text-transform: uppercase; color: #94a3b8; font-weight: 600;">Your Unique Door Access QR Code</p>
              ${
                qrImgSrc
                  ? `<img src="${qrImgSrc}" alt="Your Unique Door QR Code" width="210" height="210" style="display:block;margin:0 auto 12px auto;border-radius:10px;background:#ffffff;padding:8px;" />`
                  : ""
              }
              <div style="font-size: 18px; font-weight: 800; letter-spacing: 0.5px; color: #10b981; font-family: sans-serif; margin: 6px 0;">SHOW THIS QR AT DOOR MACHINE</div>
              <p style="margin: 8px 0 12px 0; font-size: 12px; color: #cbd5e1; line-height: 1.5;">
                This QR code is generated exclusively for <strong>${name}</strong> and is valid only during your booked slot. Show it to the door machine scanner to unlock entry.
              </p>

              <div class="validity-box">
                <div><strong style="color: #6ee7b7;">QR Generated Time:</strong> ${qrValidity.generatedAtLabel}</div>
                <div><strong style="color: #6ee7b7;">Slot Timing:</strong> ${qrValidity.slotHoursLabel}</div>
                <div><strong style="color: #6ee7b7;">Available From:</strong> ${qrValidity.validFromLabel}</div>
                <div><strong style="color: #6ee7b7;">Valid Until (Expires):</strong> ${qrValidity.validUntilLabel}</div>
                <div><strong style="color: #6ee7b7;">Total Validity Duration:</strong> ${qrValidity.durationLabel}</div>
              </div>

              <a href="${verifyPageUrl}" style="display: inline-block; background-color: #10b981; color: #0f172a !important; padding: 11px 22px; border-radius: 8px; font-size: 13px; font-weight: 700; text-decoration: none;">Verify Booking Online &rarr;</a>
              <p style="margin: 12px 0 0 0; font-size: 11px; color: #94a3b8;">To exit the study sanctuary, press the green push-to-exit button inside.</p>
            </div>

            <table class="details-table">
              <tr>
                <td class="label">Allocated Seat</td>
                <td class="val">${seatLabel}</td>
              </tr>
              <tr>
                <td class="label">Study Hall Zone</td>
                <td class="val">${roomName}</td>
              </tr>
              <tr>
                <td class="label">Plan / Time Slot</td>
                <td class="val">${timeSlotOrDuration} &bull; ${qrValidity.slotHoursLabel}</td>
              </tr>
              <tr>
                <td class="label">QR Generated Time</td>
                <td class="val">${qrValidity.generatedAtLabel}</td>
              </tr>
              <tr>
                <td class="label">Valid From</td>
                <td class="val">${qrValidity.validFromLabel}</td>
              </tr>
              <tr>
                <td class="label">Valid Until (Expires)</td>
                <td class="val">${qrValidity.validUntilLabel}</td>
              </tr>
              <tr>
                <td class="label">How Long Available</td>
                <td class="val">${qrValidity.durationLabel}</td>
              </tr>
              <tr>
                <td class="label">Valid Dates</td>
                <td class="val">${slotDates}</td>
              </tr>
              <tr>
                <td class="label">Total Paid (Incl. GST)</td>
                <td class="val" style="color: #047857; font-size: 15px;">&#8377;${amountRupees}</td>
              </tr>
            </table>

            <div style="text-align: center; margin: 24px 0 10px 0;">
              <a href="${siteUrl}/dashboard" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 12px 28px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none;">View Workstation in Student Portal &rarr;</a>
            </div>
          </div>
            <div class="footer">
            Elite Study Zone &bull; Amrut Nagar, Near Shreyas Cinema, Ghatkopar West, Mumbai 400086<br>
            24/7 QR Code Door Scanner Access &bull; Push-to-Exit &bull; Superfast Wi-Fi &bull; Air Conditioned<br>
            GST Reg: 27AASFE1892B1Z8 &bull; info@elitestudyzone.in &bull; +91 93246 89280
          </div>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to,
    subject: `QR Door Scanner Activated: ${seatLabel} (${bookingRef}) - Elite Study Zone`,
    html,
    attachments,
  });
}
