import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "@jest/globals";
import { createApp } from "../src/app.js";
import { Task } from "../src/models/Task.js";
import { User } from "../src/models/User.js";
import { WorkspaceActivity } from "../src/models/WorkspaceActivity.js";
import { AUTH_COOKIE_NAME, createSessionToken, hashPassword } from "../src/services/auth.js";

const adminId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const targetId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const validTask = {
  title: "Finalize product roadmap",
  description: "Align milestones with the team.",
  assignee: "Olivia Rhye",
  priority: "High",
  dueDate: "2026-11-29",
  status: "In progress",
};

function userRecord(id, role = "Admin", overrides = {}) {
  return {
    _id: { toString: () => id },
    name: "Ada Lovelace",
    email: "ada@example.com",
    role,
    active: true,
    ...overrides,
  };
}

function taskRecord(id, values = validTask) {
  return { _id: { toString: () => id }, ...values };
}

function queryResult(value) {
  return { exec: async () => value };
}

let server;
let baseUrl;
let role;
let currentUser;
let task;

describe("Auth and CRUD routes", () => {
  const previousJwtSecret = process.env.AUTH_JWT_SECRET;

  beforeAll(async () => {
    process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
    server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  beforeEach(async () => {
    role = "Admin";
    currentUser = userRecord(adminId, role, {
      passwordHash: await hashPassword("a-secure-password"),
    });
    task = taskRecord(targetId);

    jest.spyOn(User, "findById").mockImplementation((id) => queryResult(
      id === adminId ? currentUser : userRecord(id, "Member"),
    ));
    jest.spyOn(User, "find").mockReturnValue({
      sort: () => ({ limit: () => queryResult([userRecord(targetId, "Member")]) }),
    });
    jest.spyOn(User, "create").mockImplementation(async (values) => userRecord(targetId, values.role, values));
    jest.spyOn(User, "findOne").mockReturnValue({
      select: () => queryResult(currentUser),
    });
    jest.spyOn(User, "findByIdAndUpdate").mockImplementation((id, values) => queryResult(
      userRecord(id, values.role || "Member", values),
    ));
    jest.spyOn(User, "findByIdAndDelete").mockImplementation((id) => queryResult(userRecord(id, "Member")));

    jest.spyOn(Task, "find").mockReturnValue({
      sort: () => ({ limit: () => queryResult([task]) }),
    });
    jest.spyOn(Task, "create").mockImplementation(async (values) => taskRecord(targetId, values));
    jest.spyOn(Task, "findById").mockImplementation((id) => queryResult(id === targetId ? task : null));
    jest.spyOn(Task, "findByIdAndUpdate").mockImplementation((id, values) => queryResult(
      id === targetId ? taskRecord(id, { ...task, ...values }) : null,
    ));
    jest.spyOn(Task, "findByIdAndDelete").mockImplementation((id) => queryResult(id === targetId ? task : null));
    jest.spyOn(WorkspaceActivity, "create").mockImplementation(async (values) => ({
      ...values,
      _id: { toString: () => "cccccccccccccccccccccccc" },
      createdAt: new Date(),
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousJwtSecret;
  });

  async function authenticatedFetch(path, options = {}, id = adminId) {
    return fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        ...options.headers,
        Cookie: `${AUTH_COOKIE_NAME}=${createSessionToken(id)}`,
      },
    });
  }

  test("registration, login, current-user lookup, and logout handle credentials safely", async () => {
    const registration = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ada Lovelace",
        email: "ADA@example.com",
        password: "a-secure-password",
      }),
    });
    expect(registration.status).toBe(201);
    const registered = await registration.json();
    expect(registered.email).toBe("ada@example.com");
    expect(registered.passwordHash).toBeUndefined();
    expect(registration.headers.get("set-cookie")).toMatch(/HttpOnly/i);

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com", password: "a-secure-password" }),
    });
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie")).toMatch(/HttpOnly/i);

    const me = await authenticatedFetch("/auth/me");
    expect(me.status).toBe(200);
    expect((await me.json()).id).toBe(adminId);

    const logout = await fetch(`${baseUrl}/auth/logout`, { method: "POST" });
    expect(logout.status).toBe(204);
    expect(logout.headers.get("set-cookie")).toMatch(/pulseworks_session=;/);
  });

  test("task routes require authentication and support create, read, update, and admin-only delete", async () => {
    expect((await fetch(`${baseUrl}/tasks`)).status).toBe(401);

    const list = await authenticatedFetch("/tasks");
    expect(list.status).toBe(200);
    expect((await list.json())[0].id).toBe(targetId);

    const created = await authenticatedFetch("/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validTask),
    });
    expect(created.status).toBe(201);
    expect((await created.json()).title).toBe(validTask.title);

    const detail = await authenticatedFetch(`/tasks/${targetId}`);
    expect(detail.status).toBe(200);

    const updated = await authenticatedFetch(`/tasks/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "In review" }),
    });
    expect(updated.status).toBe(200);
    expect((await updated.json()).status).toBe("In review");

    const memberDelete = await authenticatedFetch(`/tasks/${targetId}`, { method: "DELETE" }, targetId);
    expect(memberDelete.status).toBe(403);

    const deleted = await authenticatedFetch(`/tasks/${targetId}`, { method: "DELETE" });
    expect(deleted.status).toBe(204);
  });

  test("admin user routes support CRUD, while members cannot access them", async () => {
    const list = await authenticatedFetch("/users");
    expect(list.status).toBe(200);
    expect((await list.json())[0].id).toBe(targetId);

    const created = await authenticatedFetch("/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Grace Hopper",
        email: "grace@example.com",
        password: "another-secure-password",
        role: "Member",
      }),
    });
    expect(created.status).toBe(201);
    expect((await created.json()).passwordHash).toBeUndefined();

    const detail = await authenticatedFetch(`/users/${targetId}`);
    expect(detail.status).toBe(200);

    const updated = await authenticatedFetch(`/users/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    });
    expect(updated.status).toBe(200);
    expect((await updated.json()).active).toBe(false);

    role = "Member";
    currentUser = userRecord(adminId, role);
    const forbiddenList = await authenticatedFetch("/users");
    expect(forbiddenList.status).toBe(403);

    role = "Admin";
    currentUser = userRecord(adminId, role);
    const deleted = await authenticatedFetch(`/users/${targetId}`, { method: "DELETE" });
    expect(deleted.status).toBe(204);
  });

  test("CRUD routes reject malformed identifiers and invalid payloads", async () => {
    const invalidTask = await authenticatedFetch("/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...validTask, priority: "Urgent" }),
    });
    expect(invalidTask.status).toBe(400);

    const invalidTaskId = await authenticatedFetch("/tasks/not-an-object-id");
    expect(invalidTaskId.status).toBe(400);

    const invalidUserId = await authenticatedFetch("/users/not-an-object-id");
    expect(invalidUserId.status).toBe(400);
  });
});
