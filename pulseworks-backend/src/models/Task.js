import mongoose from "mongoose";

export const TASK_ASSIGNEES = [
  "Olivia Rhye",
  "Phoenix Baker",
  "Lana Steiner",
  "Demi Wilkinson",
  "Candice Wu",
];

export const TASK_PRIORITIES = ["Low", "Medium", "High"];
export const TASK_STATUSES = ["To do", "In progress", "In review"];

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    assignee: { type: String, required: true, enum: TASK_ASSIGNEES },
    priority: { type: String, required: true, enum: TASK_PRIORITIES },
    dueDate: {
      type: String,
      required: true,
      validate: {
        validator: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value,
        message: "dueDate must be a valid calendar date in YYYY-MM-DD format.",
      },
    },
    status: { type: String, required: true, enum: TASK_STATUSES },
    attachmentUrl: {
      type: String,
      validate: {
        validator: (value) => {
          try {
            const url = new URL(value);
            return url.protocol === "https:" && (url.hostname === "cloudinary.com" || url.hostname.endsWith(".cloudinary.com"));
          } catch {
            return false;
          }
        },
        message: "attachmentUrl must be an HTTPS Cloudinary URL.",
      },
    },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

export const Task = mongoose.model("Task", taskSchema);
