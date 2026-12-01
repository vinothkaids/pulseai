import { v2 as cloudinary } from "cloudinary";
import { HttpError } from "../middleware/errors.js";

export async function uploadTaskImage(buffer) {
  if (!process.env.CLOUDINARY_URL) {
    throw new HttpError(503, "Image uploads are not configured.");
  }

  cloudinary.config({ secure: true });

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      (error, uploaded) => {
        if (error) {
          reject(new HttpError(502, "Cloudinary could not store the task attachment."));
          return;
        }
        resolve(uploaded);
      },
      { resource_type: "image", folder: "pulseworks/tasks" },
    );
    stream.end(buffer);
  });

  if (!result?.secure_url || !result.secure_url.startsWith("https://")) {
    throw new HttpError(502, "Cloudinary did not return a secure attachment URL.");
  }
  return result.secure_url;
}
