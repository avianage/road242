// Reads one run from a file exported by Strava or a watch: FIT, TCX or GPX. Only the start,
// distance and time come out. The route is used to measure a GPX file and then forgotten.

export type RunFile = {
  startedAt: number;
  endedAt: number;
  km: number;
  /** Without the pauses. */
  seconds: number;
  format: "FIT" | "TCX" | "GPX";
  /** Null when the file doesn't say what the activity was. */
  isRun: boolean | null;
};

type Read = { ok: true; run: RunFile } | { ok: false; error: string };

const UNREADABLE = "This file couldn't be read. Export it again as Original, TCX or GPX.";
const FASTEST = 150;
const SLOWEST = 1800;

export function readRunFile(bytes: Uint8Array, now: number): Read {
  let run: RunFile | null = null;
  try {
    run = isFit(bytes) ? readFit(bytes) : readXml(new TextDecoder().decode(bytes));
  } catch {
    // Cut-off or damaged files end up here.
  }
  if (!run || !Number.isFinite(run.startedAt)) return { ok: false, error: UNREADABLE };
  if (run.isRun === false) return { ok: false, error: "This activity isn't a run." };
  if (!(run.km >= 0.1 && run.km <= 100) || !(run.seconds > 0)) {
    return { ok: false, error: "This file has no usable distance and time." };
  }
  const pace = run.seconds / run.km;
  if (pace < FASTEST || pace > SLOWEST) {
    return { ok: false, error: "The pace in this file doesn't look like a run." };
  }
  if (run.startedAt > now) return { ok: false, error: "This run starts in the future." };
  const km = Math.round(run.km * 100) / 100;
  return { ok: true, run: { ...run, km, seconds: Math.round(run.seconds) } };
}

// FIT, the binary format of watches

const FIT_EPOCH_S = 631_065_600;
const SESSION = 18;
const FIELD = { startTime: 2, sport: 5, elapsed: 7, timer: 8, distance: 9 };
const RUNNING = 1;
const GENERIC = 0;

const isFit = (bytes: Uint8Array) =>
  bytes.length > 12 && String.fromCharCode(...bytes.subarray(8, 12)) === ".FIT";

type Layout = {
  message: number;
  isLittle: boolean;
  fields: { id: number; size: number }[];
  extra: number;
};

/** Walks the records and keeps the session totals. Reading past the end throws. */
function readFit(bytes: Uint8Array): RunFile | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const layouts = new Map<number, Layout>();
  const sessions: Map<number, number>[] = [];
  let at = view.getUint8(0);
  const end = at + view.getUint32(4, true);
  if (end > bytes.length) return null;
  while (at < end) {
    const header = view.getUint8(at++);
    const isShort = (header & 0x80) !== 0;
    const local = isShort ? (header >> 5) & 3 : header & 15;
    if (!isShort && header & 0x40) {
      const isLittle = view.getUint8(at + 1) === 0;
      const message = view.getUint16(at + 2, isLittle);
      const count = view.getUint8(at + 4);
      at += 5;
      const fields = Array.from({ length: count }, (_, i) => ({
        id: view.getUint8(at + i * 3),
        size: view.getUint8(at + i * 3 + 1),
      }));
      at += count * 3;
      let extra = 0;
      if (header & 0x20) {
        const own = view.getUint8(at++);
        for (let i = 0; i < own; i++) extra += view.getUint8(at + i * 3 + 1);
        at += own * 3;
      }
      layouts.set(local, { message, isLittle, fields, extra });
      continue;
    }
    const layout = layouts.get(local);
    if (!layout) return null;
    const values = new Map<number, number>();
    for (const { id, size } of layout.fields) {
      if (layout.message === SESSION) {
        if (size === 4) {
          const value = view.getUint32(at, layout.isLittle);
          if (value !== 0xffffffff) values.set(id, value);
        } else if (size === 1 && view.getUint8(at) !== 0xff) values.set(id, view.getUint8(at));
      }
      at += size;
    }
    at += layout.extra;
    if (layout.message === SESSION) sessions.push(values);
  }
  // Several sessions are a multisport event, not one run.
  if (sessions.length !== 1) return null;
  const [session] = sessions;
  const start = session.get(FIELD.startTime);
  const distance = session.get(FIELD.distance);
  const elapsed = session.get(FIELD.elapsed);
  const timer = session.get(FIELD.timer) ?? elapsed;
  if (start === undefined || distance === undefined || timer === undefined) return null;
  const sport = session.get(FIELD.sport);
  const startedAt = (start + FIT_EPOCH_S) * 1000;
  return {
    startedAt,
    endedAt: startedAt + Math.max(elapsed ?? 0, timer),
    km: distance / 100_000,
    seconds: timer / 1000,
    format: "FIT",
    isRun: sport === undefined || sport === GENERIC ? null : sport === RUNNING,
  };
}

// TCX and GPX, both XML

function readXml(xml: string): RunFile | null {
  if (/<TrainingCenterDatabase[\s>]/.test(xml)) return readTcx(xml);
  if (/<gpx[\s>]/.test(xml)) return readGpx(xml);
  return null;
}

const first = (xml: string, tag: string): string | null =>
  new RegExp(`<${tag}(?:\\s[^>]*)?>\\s*([^<]*?)\\s*</${tag}>`).exec(xml)?.[1] ?? null;

function readTcx(xml: string): RunFile | null {
  const sports = [...xml.matchAll(/<Activity\s[^>]*Sport="([^"]*)"/g)].map((match) => match[1]);
  if (sports.length !== 1) return null;
  const laps = [...xml.matchAll(/<Lap\s[^>]*StartTime="([^"]+)"[^>]*>([\s\S]*?)<\/Lap>/g)];
  if (!laps.length) return null;
  let km = 0;
  let seconds = 0;
  for (const [, , lap] of laps) {
    // The lap's own totals come before its track, which repeats the distance per point.
    const totals = lap.split("<Track")[0];
    km += Number(first(totals, "DistanceMeters")) / 1000;
    seconds += Number(first(totals, "TotalTimeSeconds"));
  }
  const startedAt = Date.parse(laps[0][1]);
  const last = [...xml.matchAll(/<Time>\s*([^<]+?)\s*<\/Time>/g)].at(-1)?.[1];
  const endedAt = Math.max(startedAt + seconds * 1000, last ? Date.parse(last) || 0 : 0);
  const sport = sports[0].toLowerCase();
  const isRun = sport === "running" ? true : sport === "other" || !sport ? null : false;
  return { startedAt, endedAt, km, seconds, format: "TCX", isRun };
}

const EARTH_KM = 6371.0088;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

type Point = { lat: number; lon: number; time: number };

function kmBetween(a: Point, b: Point): number {
  const half = (from: number, to: number) => Math.sin(radians(to - from) / 2) ** 2;
  const h =
    half(a.lat, b.lat) + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * half(a.lon, b.lon);
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const LONG_GAP_S = 30;
const STANDING_KM_PER_S = 0.0005;

function readGpx(xml: string): RunFile | null {
  if ([...xml.matchAll(/<trk[\s>]/g)].length !== 1) return null;
  let km = 0;
  let seconds = 0;
  let start: Point | null = null;
  let end: Point | null = null;
  for (const segment of xml.split(/<trkseg[\s>]/).slice(1)) {
    let before: Point | null = null;
    for (const [, attributes, inside] of segment.matchAll(/<trkpt\s([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
      const value = (name: string) =>
        Number(new RegExp(`\\b${name}="([^"]+)"`).exec(attributes)?.[1] ?? NaN);
      const point = {
        lat: value("lat"),
        lon: value("lon"),
        time: Date.parse(first(inside, "time") ?? ""),
      };
      if (![point.lat, point.lon, point.time].every(Number.isFinite)) continue;
      if (before) {
        const step = kmBetween(before, point);
        const passed = (point.time - before.time) / 1000;
        km += step;
        // A long gap without moving is a pause. One while moving is only lost signal.
        if (passed <= LONG_GAP_S || step / passed > STANDING_KM_PER_S) seconds += passed;
      }
      before = point;
      start ??= point;
      end = point;
    }
  }
  if (!start || !end) return null;
  const type = first(xml.slice(xml.search(/<trk[\s>]/)).split("<trkseg")[0], "type")?.toLowerCase();
  // Strava has also written its own number for a run here.
  const isRun = !type ? null : /run/.test(type) || type === "9";
  return { startedAt: start.time, endedAt: end.time, km, seconds, format: "GPX", isRun };
}
