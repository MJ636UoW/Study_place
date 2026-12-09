import mongoose, { Schema, Document, Model } from "mongoose";

export interface IStudySession extends Document {
  userEmail: string;
  userName: string;
  bookingRef?: string;
  seatId?: string;
  seatLabel?: string;
  loginAt: Date;
  logoutAt?: Date | null;
  durationMinutes: number;
  durationSeconds: number;
  status: "active" | "completed";
  source: "portal_login" | "dashboard_open" | "qr_checkin" | "manual";
  createdAt: Date;
  updatedAt: Date;
}

const StudySessionSchema: Schema<IStudySession> = new Schema(
  {
    userEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    userName: { type: String, default: "Scholar", trim: true },
    bookingRef: { type: String, default: "" },
    seatId: { type: String, default: "" },
    seatLabel: { type: String, default: "" },
    loginAt: { type: Date, required: true, default: Date.now },
    logoutAt: { type: Date, default: null },
    durationMinutes: { type: Number, default: 0 },
    durationSeconds: { type: Number, default: 0 },
    status: { type: String, enum: ["active", "completed"], default: "active", index: true },
    source: {
      type: String,
      enum: ["portal_login", "dashboard_open", "qr_checkin", "manual"],
      default: "portal_login",
    },
  },
  { timestamps: true }
);

export const StudySession: Model<IStudySession> =
  mongoose.models.StudySession || mongoose.model<IStudySession>("StudySession", StudySessionSchema);

export default StudySession;
