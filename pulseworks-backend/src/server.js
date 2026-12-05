import "dotenv/config";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { createWorkspaceSocketServer } from "./realtime.js";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
const app = createApp();
const server = createServer(app);
const io = createWorkspaceSocketServer(server);
app.set("io", io);
if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be set.");
}
if (!process.env.AUTH_JWT_SECRET || Buffer.byteLength(process.env.AUTH_JWT_SECRET) < 32) {
  throw new Error("AUTH_JWT_SECRET must contain at least 32 characters.");
}

await mongoose.connect(process.env.MONGODB_URI);
server.listen(port, () => {
  console.log(`PulseWorks API listening on port ${port}.`);
});
