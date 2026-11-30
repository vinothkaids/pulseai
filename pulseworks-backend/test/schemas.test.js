import test from "node:test";
import assert from "node:assert/strict";
import {
  taskCreateSchema,
  taskUpdateSchema,
  userCreateSchema,
  userUpdateSchema,
} from "../src/validation/schemas.js";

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

test("user emails are normalized and unknown properties are rejected", () => {
  assert.deepEqual(userCreateSchema.parse({ name: " Ada Lovelace ", email: "ADA@example.com" }), {
    name: "Ada Lovelace",
    email: "ada@example.com",
    role: "Member",
    active: true,
  });
  assert.equal(userUpdateSchema.safeParse({ email: "valid@example.com", passwordHash: "secret" }).success, false);
});
