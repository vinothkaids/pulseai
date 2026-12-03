import test from "node:test";
import assert from "node:assert/strict";
import {
  taskCreateSchema,
  taskSummaryInputSchema,
  taskUpdateSchema,
  userRegistrationSchema,
  userCreateSchema,
  userUpdateSchema,
} from "../src/validation/schemas.js";
import { Task } from "../src/models/Task.js";
import { publicUserRole } from "../src/models/User.js";

const validTask = {
  title: "Finalize product roadmap",
  description: "Align milestones with the team.",
  assignee: "Olivia Rhye",
  priority: "High",
  dueDate: "2026-11-29",
  status: "In progress",
};

test("task input is trimmed and unknown properties are rejected", () => {
  assert.equal(taskCreateSchema.parse({ ...validTask, title: "  Roadmap task  " }).title, "Roadmap task");
  assert.equal(taskCreateSchema.safeParse({ ...validTask, isAdmin: true }).success, false);
});

test("task dates and empty partial updates are rejected", () => {
  assert.equal(taskCreateSchema.safeParse({ ...validTask, dueDate: "2026-02-30" }).success, false);
  assert.equal(taskUpdateSchema.safeParse({}).success, false);
});

test("AI task summary input is trimmed, bounded, and strict", () => {
  assert.deepEqual(taskSummaryInputSchema.parse({ title: "  Roadmap task  ", description: "  Align the team.  " }), {
    title: "Roadmap task",
    description: "Align the team.",
  });
  assert.equal(taskSummaryInputSchema.safeParse({ title: "A", description: "" }).success, false);
  assert.equal(taskSummaryInputSchema.safeParse({ title: "Roadmap task", description: "details", userId: "other" }).success, false);
});

test("task attachments accept only HTTPS Cloudinary URLs", () => {
  const task = new Task({ ...validTask, attachmentUrl: "https://res.cloudinary.com/demo/image/upload/task.png" });
  assert.equal(task.validateSync(), undefined);

  const insecureTask = new Task({ ...validTask, attachmentUrl: "http://res.cloudinary.com/demo/image/upload/task.png" });
  assert.equal(insecureTask.validateSync().errors.attachmentUrl.message, "attachmentUrl must be an HTTPS Cloudinary URL.");
});

test("user emails are normalized and unknown properties are rejected", () => {
  assert.deepEqual(userCreateSchema.parse({ name: " Ada Lovelace ", email: "ADA@example.com" }), {
    name: "Ada Lovelace",
    email: "ada@example.com",
    role: "Member",
    active: true,
  });
  assert.equal(userUpdateSchema.safeParse({ email: "valid@example.com", passwordHash: "secret" }).success, false);
});

test("public registration always creates a member and enforces password length", () => {
  const input = userRegistrationSchema.parse({
    name: "Ada Lovelace",
    email: "ADA@example.com",
    password: "a-secure-password",
  });

  assert.equal(input.email, "ada@example.com");
  assert.equal(userRegistrationSchema.safeParse({ ...input, role: "Admin" }).success, false);
  assert.equal(userRegistrationSchema.safeParse({ ...input, password: "short" }).success, false);
});

test("legacy manager accounts resolve to member permissions", () => {
  assert.equal(publicUserRole("Manager"), "Member");
  assert.equal(publicUserRole("Admin"), "Admin");
});
