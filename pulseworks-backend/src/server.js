import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
const app = createApp();
if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be set.");
}

await mongoose.connect(process.env.MONGODB_URI);
app.listen(port, () => {
  console.log(`PulseWorks API listening on port ${port}.`);
});
