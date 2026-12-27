import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanPhoto,
  loadPhoto,
  PhotoError,
  removePhoto,
  storePhoto,
} from "../src/server/photos.ts";

/** A sideways phone photo, taken in Bengaluru according to its GPS data. */
const phonePhoto = () =>
  sharp({ create: { width: 2400, height: 1800, channels: 3, background: "#c96" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Make: "TESTPHONE" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "12/1 58/1 1770/100",
        GPSLongitudeRef: "E",
        GPSLongitude: "77/1 35/1 4040/100",
      },
    })
    .toBuffer();

const GPS_TAG = [Buffer.from([0x88, 0x25]), Buffer.from([0x25, 0x88])];

describe("cleaning a photo on the server", () => {
  it("removes the location and everything else about the phone", async () => {
    const original = await phonePhoto();
    const exif = (await sharp(original).metadata()).exif!;
    expect(GPS_TAG.some((tag) => exif.includes(tag))).toBe(true);
    expect(original.includes("TESTPHONE")).toBe(true);

    const clean = await cleanPhoto(original);
    const { exif: left, xmp, iptc, orientation } = await sharp(clean).metadata();
    expect([left, xmp, iptc, orientation]).toEqual([undefined, undefined, undefined, undefined]);
    expect(clean.includes("TESTPHONE")).toBe(false);
    expect(clean.includes("Exif")).toBe(false);
  });

  it("turns it upright and makes it smaller", async () => {
    const { width, height, format } = await sharp(await cleanPhoto(await phonePhoto())).metadata();
    expect([width, height, format]).toEqual([1200, 1600, "jpeg"]);
  });

  it("explains what it can't read", async () => {
    const heic = Buffer.concat([
      Buffer.from([0, 0, 0, 24]),
      Buffer.from("ftypheic"),
      Buffer.alloc(64),
    ]);
    await expect(cleanPhoto(heic)).rejects.toThrow("HEIC photo couldn't be read");
    await expect(cleanPhoto(Buffer.from("hello"))).rejects.toThrow(PhotoError);
  });
});

describe("storing photos", () => {
  beforeEach(async () => {
    process.env.DATA_DIR = await mkdtemp(path.join(tmpdir(), "road242-test-"));
  });
  afterEach(async () => {
    await rm(process.env.DATA_DIR!, { recursive: true });
    delete process.env.DATA_DIR;
  });

  it("saves, loads and removes one", async () => {
    const name = await storePhoto(Buffer.from("jpeg"));
    expect((await loadPhoto(name)).toString()).toBe("jpeg");
    await removePhoto(name);
    expect(await readdir(path.join(process.env.DATA_DIR!, "photos"))).toEqual([]);
  });

  it("never reads outside the photos folder", () => {
    expect(() => loadPhoto("../road242.db")).toThrow("Not a photo name");
  });
});
