import { z } from "zod";
import { TASK_ASSIGNEES, TASK_PRIORITIES, TASK_STATUSES } from "../models/Task.js";
import { USER_ROLES } from "../models/User.js";

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Expected a valid calendar date in YYYY-MM-DD format.");

export const taskCreateSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500),
  assignee: z.enum(TASK_ASSIGNEES),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: calendarDate,
  status: z.enum(TASK_STATUSES),
}).strict();

export const taskUpdateSchema = taskCreateSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one task field to update.",
);

export const taskSummaryInputSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500),
}).strict();

export const userCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  role: z.enum(USER_ROLES).default("Member"),
  active: z.boolean().default(true),
}).strict();

const password = z.string().min(8).max(128);

export const userRegistrationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password,
}).strict();

export const adminUserCreateSchema = userRegistrationSchema.extend({
  role: z.enum(USER_ROLES).default("Member"),
}).strict();

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
  role: z.enum(USER_ROLES).optional(),
  active: z.boolean().optional(),
}).strict().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one user field to update.",
);
