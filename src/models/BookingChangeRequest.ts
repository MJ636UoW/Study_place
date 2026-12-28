import mongoose, { Schema, Document, Model } from "mongoose";
import type { BookingMode, SplitSession } from "@/lib/booking/splitSessions";

export type ChangeRequestType = "SLOT_CHANGE" | "EXTENSION" | "CANCELLATION";
export type ChangeRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ScheduleSnapshot {
  startDate: string;
  endDate: string;
  startHour?: number | null;
  hours: number;
  dailySlot?: string;
  bookingMode?: BookingMode;
  splitSessions?: SplitSession[];
}

export interface IBookingChangeRequest extends Document {
  requestId: string;
  bookingRef: string;
  userEmail: string;
  userName: string;
  type: ChangeRequestType;
  status: ChangeRequestStatus;
  reason?: string;
  currentSchedule: ScheduleSnapshot;
  proposedSchedule?: ScheduleSnapshot;
  additionalHours?: number;
  additionalAmountPaise?: number;
  adminNote?: string;
  decidedBy?: string;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ScheduleSnapshotSchema = new Schema(
  {
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    startHour: { type: Number, default: null },
    hours: { type: Number, required: true },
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
  },
  { _id: false }
);

const BookingChangeRequestSchema: Schema<IBookingChangeRequest> = new Schema(
  {
    requestId: { type: String, required: true, unique: true, index: true },
    bookingRef: { type: String, required: true, index: true },
    userEmail: { type: String, required: true, lowercase: true, index: true },
    userName: { type: String, required: true },
    type: { type: String, enum: ["SLOT_CHANGE", "EXTENSION", "CANCELLATION"], required: true },
    status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING" },
    reason: { type: String, default: "" },
    currentSchedule: { type: ScheduleSnapshotSchema, required: true },
    proposedSchedule: { type: ScheduleSnapshotSchema, default: undefined },
    additionalHours: { type: Number, default: 0 },
    additionalAmountPaise: { type: Number, default: 0 },
    adminNote: { type: String, default: "" },
    decidedBy: { type: String, default: "" },
    decidedAt: { type: Date, default: undefined },
  },
  { timestamps: true }
);

export const BookingChangeRequest: Model<IBookingChangeRequest> =
  mongoose.models.BookingChangeRequest ||
  mongoose.model<IBookingChangeRequest>("BookingChangeRequest", BookingChangeRequestSchema);

export default BookingChangeRequest;
