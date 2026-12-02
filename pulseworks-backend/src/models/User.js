import mongoose from "mongoose";

export const USER_ROLES = ["Admin", "Member"];

export function publicUserRole(role) {
  return role === "Admin" ? "Admin" : "Member";
}

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, unique: true },
    role: { type: String, required: true, enum: USER_ROLES, default: "Member" },
    passwordHash: { type: String, required: true, select: false },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

export const User = mongoose.model("User", userSchema);
