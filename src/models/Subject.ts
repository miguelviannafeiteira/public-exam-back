import mongoose, { Document, Schema } from "mongoose";

export interface ISubject extends Document {
  name: string;
  durationMinutes: number;
  elapsedSeconds: number;
  isRunning: boolean;
  lastStartedAt: Date | null;
  order: number;
  color: string;
  notes: string;
  completedCycles: number;
  totalStudiedSeconds: number;
  createdAt: Date;
  updatedAt: Date;
}

const SubjectSchema = new Schema<ISubject>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 1,
    },
    elapsedSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
    isRunning: {
      type: Boolean,
      default: false,
    },
    lastStartedAt: {
      type: Date,
      default: null,
    },
    order: {
      type: Number,
      required: true,
      default: 0,
      index: true,
    },
    color: {
      type: String,
      default: "#6366f1",
    },
    notes: {
      type: String,
      default: "",
    },
    completedCycles: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalStudiedSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const Subject = mongoose.model<ISubject>("Subject", SubjectSchema);
