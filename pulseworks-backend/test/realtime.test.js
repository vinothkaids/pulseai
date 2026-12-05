import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { io as createClient } from "socket.io-client";
import { createApp } from "../src/app.js";
import { createWorkspaceSocketServer } from "../src/realtime.js";
import { User } from "../src/models/User.js";
import { WorkspaceActivity } from "../src/models/WorkspaceActivity.js";
import { WorkspaceMessage } from "../src/models/WorkspaceMessage.js";
import { AUTH_COOKIE_NAME, createSessionToken } from "../src/services/auth.js";

test("workspace sockets require a valid session and broadcast persisted chat", async (t) => {
  const previousJwtSecret = process.env.AUTH_JWT_SECRET;
  const previousFindById = User.findById;
  const previousActivityFind = WorkspaceActivity.find;
  const previousMessageFind = WorkspaceMessage.find;
  const previousActivityCreate = WorkspaceActivity.create;
  const previousMessageCreate = WorkspaceMessage.create;
  process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";

  User.findById = (id) => ({
    exec: async () => ({
      _id: { toString: () => id },
      name: id === "member-id" ? "Ada Lovelace" : "Grace Hopper",
      active: true,
    }),
  });
  let storedMessageInput;
  WorkspaceMessage.create = async (input) => {
    storedMessageInput = input;
    return {
      _id: { toString: () => "message-id" },
      ...input,
      createdAt: new Date("2026-12-05T12:00:00.000Z"),
    };
  };
  WorkspaceActivity.create = async (input) => ({
    _id: { toString: () => "activity-id" },
    ...input,
    createdAt: new Date("2026-12-05T12:00:00.000Z"),
  });
  WorkspaceActivity.find = () => ({
    sort() { return this; },
    limit() { return this; },
    exec: async () => [],
  });
  WorkspaceMessage.find = () => ({
    sort() { return this; },
    limit() { return this; },
    exec: async () => [],
  });

  const app = createApp();
  const httpServer = createServer(app);
  const ioServer = createWorkspaceSocketServer(httpServer);
  app.set("io", ioServer);
  httpServer.listen(0);
  await once(httpServer, "listening");

  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => ioServer.close(resolve));
    User.findById = previousFindById;
    WorkspaceActivity.find = previousActivityFind;
    WorkspaceMessage.find = previousMessageFind;
    WorkspaceActivity.create = previousActivityCreate;
    WorkspaceMessage.create = previousMessageCreate;
    if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousJwtSecret;
  });

  const url = `http://127.0.0.1:${httpServer.address().port}`;
  const unauthenticatedHistory = await fetch(`${url}/api/workspace/activity`);
  assert.equal(unauthenticatedHistory.status, 401);
  const authenticatedHistory = await fetch(`${url}/api/workspace/messages`, {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${createSessionToken("member-id")}` },
  });
  assert.equal(authenticatedHistory.status, 200);
  assert.deepEqual(await authenticatedHistory.json(), []);

  const unauthenticated = createClient(url, {
    path: "/api/socket.io",
    reconnection: false,
    timeout: 3000,
  });
  clients.push(unauthenticated);
  const authenticationError = await new Promise((resolve) => {
    unauthenticated.once("connect_error", resolve);
  });
  assert.match(authenticationError.message, /Authentication is required/);

  const cookie = `${AUTH_COOKIE_NAME}=${createSessionToken("member-id")}`;
  const blockedOrigin = createClient(url, {
    path: "/api/socket.io",
    extraHeaders: { Cookie: cookie, Origin: "https://untrusted.example" },
    reconnection: false,
    timeout: 3000,
  });
  clients.push(blockedOrigin);
  await new Promise((resolve) => blockedOrigin.once("connect_error", resolve));

  const member = createClient(url, {
    path: "/api/socket.io",
    extraHeaders: { Cookie: cookie },
    reconnection: false,
    timeout: 3000,
  });
  clients.push(member);
  await once(member, "connect");

  const observer = createClient(url, {
    path: "/api/socket.io",
    extraHeaders: { Cookie: `${AUTH_COOKIE_NAME}=${createSessionToken("observer-id")}` },
    reconnection: false,
    timeout: 3000,
  });
  clients.push(observer);
  await once(observer, "connect");

  const activityEvent = once(observer, "workspace:activity");
  const messageEvent = once(observer, "workspace:message");
  const acknowledgment = await new Promise((resolve, reject) => {
    member.timeout(3000).emit("workspace:message:send", { text: "Hello, workspace!" }, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
  const [activity] = await activityEvent;
  const [broadcastMessage] = await messageEvent;
  assert.equal(acknowledgment.ok, true);
  assert.equal(acknowledgment.message.text, "Hello, workspace!");
  assert.equal(acknowledgment.message.authorName, "Ada Lovelace");
  assert.equal(storedMessageInput.authorId, "member-id");
  assert.equal(broadcastMessage.text, "Hello, workspace!");
  assert.equal(broadcastMessage.authorId, "member-id");
  assert.equal(activity.type, "message_sent");
  assert.equal(activity.actorId, "member-id");

  const invalidMessage = await new Promise((resolve, reject) => {
    member.timeout(3000).emit("workspace:message:send", { text: "  " }, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
  assert.equal(invalidMessage.ok, false);
});
