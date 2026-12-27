import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { dataDir } from "./env.ts";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const LONGEST_SIDE = 1600;
const NAME = /^[0-9a-f-]{36}\.jpg$/;

/** A photo I should hear about in plain words. */
export class PhotoError extends Error {}

function isHeic(bytes: Buffer): boolean {
  return (
    bytes.toString("latin1", 4, 8) === "ftyp" &&
    /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(bytes.toString("latin1", 8, 12))
  );
}

/**
 * Re-encodes a photo as an upright JPEG. sharp writes no metadata unless asked, so the
 * location, time and phone details are gone whatever the browser sent.
 */
export async function cleanPhoto(bytes: Buffer): Promise<Buffer> {
  try {
    return await sharp(bytes, { limitInputPixels: 210_000_000 })
      .autoOrient()
      .resize({
        width: LONGEST_SIDE,
        height: LONGEST_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    throw new PhotoError(
      isHeic(bytes)
        ? "This HEIC photo couldn't be read. Take a new one here, or set your camera to save JPEG."
        : "This file couldn't be read as a photo. Try a JPEG or PNG.",
    );
  }
}

const folder = () => path.join(dataDir(), "photos");

function fileFor(name: string): string {
  if (!NAME.test(name)) throw new Error("Not a photo name");
  return path.join(folder(), name);
}

export async function storePhoto(jpeg: Buffer): Promise<string> {
  const name = `${randomUUID()}.jpg`;
  const file = fileFor(name);
  await mkdir(folder(), { recursive: true });
  await writeFile(`${file}.partial`, jpeg);
  await rename(`${file}.partial`, file);
  return name;
}

export const loadPhoto = (name: string): Promise<Buffer> => readFile(fileFor(name));

export const removePhoto = (name: string): Promise<void> => rm(fileFor(name), { force: true });
