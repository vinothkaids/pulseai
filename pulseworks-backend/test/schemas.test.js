import test from "node:test";
import assert from "node:assert/strict";
import {
  taskCreateSchema,
  taskUpdateSchema,
  userCreateSchema,
  userUpdateSchema,
} from "../src/validation/schemas.js";
import { Task } from "../src/models/Task.js";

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
