import mongoose, { Schema, Document, Model } from "mongoose";
import type { BookingMode, SplitSession } from "@/lib/booking/splitSessions";

export interface IBooking extends Document {
  bookingRef: string;
  userId?: mongoose.Types.ObjectId | string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  seatId: string;
  seatLabel?: string;
  lockerLabel?: string;
  tierName: string;
  hours: number;
  startHour?: number;
  dailySlot?: string;
  bookingMode?: BookingMode;
  splitSessions?: SplitSession[];
  startDate: Date;
  endDate: Date;
  status: "confirmed" | "pending" | "cancelled";
  amountPaise: number;
  utrNumber?: string;
  doorPin?: string;
  biometricPassCode?: string;
  qrPassToken?: string;
  fitfaatUserId?: string;
  fitfaatCodeEssl?: string;
  fitfaatQrUrl?: string;
  fitfaatMembershipId?: number;
  fitfaatMembershipHoursId?: number;
  fitfaatSeatId?: number;
  fitfaatLockerId?: number;
  fitfaatSyncStatus?: "pending" | "synced" | "partial" | "failed";
  fitfaatSyncMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BookingSchema: Schema<IBooking> = new Schema(
  {
    bookingRef: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.Mixed, default: null },
    userName: { type: String, required: true },
    userEmail: { type: String, required: true, lowercase: true, index: true },
    userPhone: { type: String, default: "" },
    seatId: { type: String, required: true },
    seatLabel: { type: String, default: "" },
    lockerLabel: { type: String, default: "None" },
    tierName: { type: String, required: true },
    hours: { type: Number, default: 1 },
    startHour: { type: Number, default: null },
    dailySlot: { type: String, default: "" },
    bookingMode: { type: String, enum: ["continuous", "split"], default: "continuous" },
    splitSessions: {
      type: [
        {
          startHour: { type: Number, required: true },
          endHour: { type: Number, required: true },
          durationHours: { type: Number, required: true },
          label: { type: String, default: "" },
        },
      ],
      default: [],
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ["confirmed", "pending", "cancelled"], default: "confirmed" },
    amountPaise: { type: Number, required: true },
    utrNumber: { type: String, default: "" },
    doorPin: { type: String, default: "" },
    biometricPassCode: { type: String, default: "" },
    qrPassToken: { type: String, default: "" },
    fitfaatUserId: { type: String, default: "" },
    fitfaatCodeEssl: { type: String, default: "" },
    fitfaatQrUrl: { type: String, default: "" },
    fitfaatMembershipId: { type: Number, default: null },
    fitfaatMembershipHoursId: { type: Number, default: null },
    fitfaatSeatId: { type: Number, default: null },
    fitfaatLockerId: { type: Number, default: null },
    fitfaatSyncStatus: { type: String, enum: ["pending", "synced", "partial", "failed"], default: "pending" },
    fitfaatSyncMessage: { type: String, default: "" },
  },
  {
    timestamps: true,
  }
);

export const Booking: Model<IBooking> =
  mongoose.models.Booking || mongoose.model<IBooking>("Booking", BookingSchema);
export default Booking;
