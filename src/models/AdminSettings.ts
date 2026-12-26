import mongoose, { Schema, Document, Model } from "mongoose";

export interface IAdminSettings extends Document {
  adminEmail: string;
  adminPasswordHash?: string;
  upiId: string;
  accountHolder: string;
  accountNumber: string;
  ifscCode: string;
  qrCodeUrl: string;
  centerPhone: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  stripePublishableKey?: string;
  stripeSecretKey?: string;
  phonepeMerchantId?: string;
  phonepeSaltKey?: string;
  phonepeSaltIndex?: string;
  phonepeEnv?: "PROD" | "UAT";
  phonepeApiVersion?: "V1" | "V2";
  gmailUser?: string;
  gmailAppPass?: string;
  googleClientId?: string;
  whatsappPhoneId?: string;
  whatsappToken?: string;
  whatsappNumber?: string;
  whatsappVerifyToken?: string;
  aiBotPrompt?: string;
  // CMS Content & Media Fields
  heroHeadline?: string;
  heroTagline?: string;
  heroWelcomeText?: string;
  topBannerText?: string;
  heroImageUrl?: string;
  galleryImages?: string[];
  hourlyRate?: number;
  dayPassRate?: number;
  weeklyRate?: number;
  monthlyRate?: number;
  oneTimeRegistrationFee?: number;
  pricingMatrix?: Array<{
    shiftId: string;
    shiftName: string;
    hours: number;
    one_visit: number;
    week: number;
    month: number;
    weekend: number;
  }>;
  lockerRates?: {
    one_visit: number;
    week: number;
    month: number;
    weekend: number;
  };
  wifiSsid?: string;
  wifiPassword?: string;
  centerAddress?: string;
  // Layout and Custom Seat/Locker Photos
  workstationLayoutImage?: string;
  lockerLayoutImage?: string;
  seatCustomImages?: Record<string, string>;
  lockerCustomImages?: Record<string, string>;
  lockerCount?: number;
  // QR Door Scanner Security Settings
  doorQrCode?: string;
  doorUnlockApiUrl?: string;
  testPass101Active?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AdminSettingsSchema: Schema<IAdminSettings> = new Schema(
  {
    adminEmail: { type: String, default: "admin@elitestudyzone.in", lowercase: true, trim: true },
    adminPasswordHash: { type: String, default: null },
    upiId: { type: String, default: "BHARATPE2E0Z0S9E5R09638@unitype", trim: true },
    accountHolder: { type: String, default: "Varunkumar Ravindra Shetty", trim: true },
    accountNumber: { type: String, default: "50200084920192", trim: true },
    ifscCode: { type: String, default: "HDFC0000123", trim: true },
    qrCodeUrl: { type: String, default: "/upi-qr.jpg" },
    centerPhone: { type: String, default: "+91 93246 89280", trim: true },
    razorpayKeyId: { type: String, default: "", trim: true },
    razorpayKeySecret: { type: String, default: "", trim: true },
    stripePublishableKey: { type: String, default: "", trim: true },
    stripeSecretKey: { type: String, default: "", trim: true },
    phonepeMerchantId: { type: String, default: "", trim: true },
    phonepeSaltKey: { type: String, default: "", trim: true },
    phonepeSaltIndex: { type: String, default: "1", trim: true },
    phonepeEnv: { type: String, enum: ["PROD", "UAT"], default: "PROD" },
    phonepeApiVersion: { type: String, enum: ["V1", "V2"], default: "V2" },
    gmailUser: { type: String, default: "", trim: true },
    gmailAppPass: { type: String, default: "", trim: true },
    googleClientId: { type: String, default: "", trim: true },
    whatsappPhoneId: { type: String, default: "", trim: true },
    whatsappToken: { type: String, default: "", trim: true },
    whatsappNumber: { type: String, default: "+91 93246 89280", trim: true },
    whatsappVerifyToken: { type: String, default: "esz_whatsapp_verify_token_2026", trim: true },
    aiBotPrompt: { type: String, default: "You are the AI Concierge for Elite Study Zone in Ghatkopar West, Mumbai. Help students with timings, passes, Wi-Fi and seat bookings." },
    // CMS defaults
    heroHeadline: { type: String, default: "Your Space for Focus, Productivity & Success." },
    heroTagline: { type: String, default: "Welcome to Elite Study Zone" },
    heroWelcomeText: { type: String, default: "A peaceful, fully air-conditioned, distraction-free sanctuary designed for serious aspirants, students, and professionals in Ghatkopar West, Mumbai." },
    topBannerText: { type: String, default: "📍 Amrut Nagar, Ghatkopar West • 24/7 QR Code Door Access • Flexible Passes from ₹49/hr" },
    heroImageUrl: { type: String, default: "/videos/center-entrance-poster.jpg" },
    galleryImages: { type: [String], default: ["/workstations/seat-09.jpg", "/workstations/seat-10.jpg", "/workstations/seat-14.jpg"] },
    hourlyRate: { type: Number, default: 49 },
    dayPassRate: { type: Number, default: 249 },
    weeklyRate: { type: Number, default: 799 },
    monthlyRate: { type: Number, default: 2499 },
    oneTimeRegistrationFee: { type: Number, default: 200 },
    pricingMatrix: {
      type: [
        {
          shiftId: { type: String, required: true },
          shiftName: { type: String, required: true },
          hours: { type: Number, required: true },
          one_visit: { type: Number, required: true },
          week: { type: Number, required: true },
          month: { type: Number, required: true },
          weekend: { type: Number, required: true },
        },
      ],
      default: undefined,
    },
    lockerRates: {
      type: {
        one_visit: { type: Number, default: 49 },
        week: { type: Number, default: 99 },
        month: { type: Number, default: 299 },
        weekend: { type: Number, default: 299 },
      },
      default: undefined,
    },
    wifiSsid: { type: String, default: "EliteStudy_5G" },
    wifiPassword: { type: String, default: "FocusQuiet2026" },
    centerAddress: { type: String, default: "Amrut Nagar, Near Shreyas Cinema, LBS Marg, Ghatkopar West, Mumbai 400086" },
    workstationLayoutImage: { type: String, default: "/room-layout.png" },
    lockerLayoutImage: { type: String, default: "/videos/center-entrance-poster.jpg" },
    seatCustomImages: { type: Map, of: String, default: {} },
    lockerCustomImages: { type: Map, of: String, default: {} },
    lockerCount: { type: Number, default: 15 },
    doorQrCode: { type: String, default: "ESZ-DOOR-SDE7261100184", trim: true },
    doorUnlockApiUrl: { type: String, default: "", trim: true },
    testPass101Active: { type: Boolean, default: true },
  },
  {
    timestamps: true,
  }
);

export const AdminSettings: Model<IAdminSettings> =
  mongoose.models.AdminSettings || mongoose.model<IAdminSettings>("AdminSettings", AdminSettingsSchema);
export default AdminSettings;
