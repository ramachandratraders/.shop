import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

/** Where uploaded images are stored on disk (created on first use). */
export const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * Verify the file really is the image type its data URL claims. The MIME type
 * in a data URL is attacker-controlled, so without this a script or HTML file
 * could be stored with an image extension.
 */
function matchesImageSignature(ext: string, buffer: Buffer): boolean {
  switch (ext) {
    case "jpg":
      return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "png":
      return (
        buffer.length > 8 &&
        buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case "gif":
      return buffer.length > 6 && /^GIF8[79]a$/.test(buffer.subarray(0, 6).toString("ascii"));
    case "webp":
      return (
        buffer.length > 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "avif":
      return buffer.length > 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp";
    default:
      return false;
  }
}

/**
 * POST /api/uploads — admin only.
 * Body: { image: "data:image/png;base64,....." }.
 * Decodes the data URL, writes it to /uploads, and returns a public URL.
 */
export async function uploadImage(req: Request, res: Response) {
  const dataUrl = String(req.body?.image ?? "");
  const match = /^data:(image\/[a-zA-Z.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new ApiError(400, "Provide an image as a base64 data URL.");

  const mime = match[1].toLowerCase();
  const ext = EXT_BY_MIME[mime];
  if (!ext) throw new ApiError(400, "Unsupported image type. Use JPG, PNG, WEBP, GIF or AVIF.");

  const buffer = Buffer.from(match[2], "base64");
  // Guard size (~6MB) even though the route parser also caps the body.
  if (buffer.length > 6 * 1024 * 1024) throw new ApiError(413, "Image is too large (max 6MB).");
  if (!matchesImageSignature(ext, buffer)) {
    throw new ApiError(400, "The uploaded file is not a valid image.");
  }

  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);

  // Absolute URL so the Next.js frontend can render it directly. PUBLIC_API_URL
  // wins so a spoofed Host header cannot poison stored image URLs.
  const base = env.publicApiUrl || `${req.protocol}://${req.get("host")}`;
  res.status(201).json({
    success: true,
    data: { url: `${base}/uploads/${filename}` },
    message: "Image uploaded.",
  });
}
