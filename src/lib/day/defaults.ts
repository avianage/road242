// Where my food lists, usual meals and times start, from "My normal day" in docs/SPEC.md.
// All of it can be edited in the app. Foods are named by their key in the foods table.
import type { ListId, MainSlot, Minutes, Place, SlotId } from "./types.ts";

export type DayTimes = Record<MainSlot | "run" | "longRun", Minutes>;

export const DEFAULT_TIMES: DayTimes = {
  breakfast: 10 * 60,
  lunch: 13 * 60,
  run: 18 * 60,
  longRun: 18 * 60,
  dinner: 21 * 60 + 30,
};

export const MEAT_DAYS = [3, 7];
const SOYA_DAYS = [1, 2, 4, 5, 6];

type Source = { key: string; list: ListId; slots: SlotId[]; most: number; days?: number[] };

const B: SlotId = "breakfast";
const L: SlotId = "lunch";
const D: SlotId = "dinner";

export const DEFAULT_SOURCES: Source[] = [
  // PG kitchen, by meal
  { key: "bread", list: "pg", slots: [B], most: 4 },
  { key: "puri-bhaji", list: "pg", slots: [B], most: 1 },
  { key: "poha", list: "pg", slots: [B], most: 1.5 },
  { key: "chowmin", list: "pg", slots: [B], most: 1 },
  { key: "paratha", list: "pg", slots: [B], most: 2 },
  { key: "rice", list: "pg", slots: [L], most: 3 },
  { key: "dal", list: "pg", slots: [L], most: 3 },
  { key: "kadhi", list: "pg", slots: [L], most: 2 },
  { key: "veg-biryani", list: "pg", slots: [L], most: 1.5 },
  { key: "curd", list: "pg", slots: [L], most: 3 },
  { key: "roti", list: "pg", slots: [D], most: 4 },
  { key: "sabzi", list: "pg", slots: [D], most: 2 },
  { key: "egg", list: "pg", slots: [D], most: 3 },
  { key: "chicken-curry", list: "pg", slots: [D], most: 2, days: MEAT_DAYS },
  { key: "egg-curry", list: "pg", slots: [D], most: 1.5, days: MEAT_DAYS },
  { key: "paneer-curry", list: "pg", slots: [D], most: 2, days: MEAT_DAYS },
  // Office
  { key: "black-coffee", list: "office", slots: [B, "preRun"], most: 1 },
  { key: "banana", list: "office", slots: [B, "preRun"], most: 2 },
  { key: "bread", list: "office", slots: [B], most: 4 },
  { key: "roti", list: "office", slots: [L, D], most: 4 },
  { key: "rice", list: "office", slots: [L, D], most: 3 },
  { key: "dal", list: "office", slots: [L, D], most: 2 },
  { key: "sabzi", list: "office", slots: [L, D], most: 2 },
  { key: "curd", list: "office", slots: [L, D, "postRun"], most: 2 },
  { key: "egg", list: "office", slots: [B, L, D, "postRun"], most: 3 },
  { key: "paneer-curry", list: "office", slots: [L, D], most: 2 },
  { key: "chicken-curry", list: "office", slots: [L, D], most: 2 },
  // My own, kept at the PG. The kettle is enough for all of it.
  { key: "black-coffee", list: "own", slots: [B, "preRun"], most: 1 },
  { key: "oats", list: "own", slots: [B], most: 1.5 },
  { key: "muesli", list: "own", slots: [B], most: 1.5 },
  { key: "milk", list: "own", slots: [B, L, "postRun", D], most: 2 },
  { key: "whey", list: "own", slots: [B, L, "postRun", D], most: 1 },
  { key: "banana", list: "own", slots: [B, "preRun"], most: 2 },
  { key: "honey", list: "own", slots: ["preRun"], most: 2 },
  { key: "dry-soya", list: "own", slots: [D], most: 1 },
];

type Usual = {
  key: string;
  name: string;
  slot: SlotId;
  place: Place;
  days?: number[];
  items: [food: string, quantity: number][];
};

/** For the same meal, the first one I can get in full is suggested. */
export const DEFAULT_USUAL_MEALS: Usual[] = [
  {
    key: "oats",
    name: "Oats, milk and banana",
    slot: B,
    place: "pg",
    items: [
      ["black-coffee", 1],
      ["oats", 1],
      ["milk", 1],
      ["banana", 1],
    ],
  },
  {
    key: "dal-rice",
    name: "Dal rice and curd",
    slot: L,
    place: "pg",
    items: [
      ["rice", 1],
      ["dal", 2],
      ["curd", 2],
    ],
  },
  {
    key: "kadhi-rice",
    name: "Kadhi rice, dal and curd",
    slot: L,
    place: "pg",
    items: [
      ["rice", 1],
      ["kadhi", 1],
      ["dal", 1],
      ["curd", 2],
    ],
  },
  {
    key: "biryani",
    name: "Biryani, dal and curd",
    slot: L,
    place: "pg",
    items: [
      ["veg-biryani", 1],
      ["dal", 1],
      ["curd", 2],
    ],
  },
  {
    key: "pre-run",
    name: "Banana, coffee and honey",
    slot: "preRun",
    place: "pg",
    items: [
      ["banana", 1],
      ["black-coffee", 1],
      ["honey", 1],
    ],
  },
  {
    key: "whey-milk",
    name: "Whey milk",
    slot: "postRun",
    place: "pg",
    items: [
      ["milk", 1],
      ["whey", 1],
    ],
  },
  {
    key: "soya-dinner",
    name: "Roti, sabzi and soya",
    slot: D,
    place: "pg",
    days: SOYA_DAYS,
    items: [
      ["roti", 2],
      ["sabzi", 1],
      ["dry-soya", 1],
    ],
  },
  {
    key: "chicken-dinner",
    name: "Roti and chicken",
    slot: D,
    place: "pg",
    days: MEAT_DAYS,
    items: [
      ["roti", 2],
      ["chicken-curry", 1],
    ],
  },
  {
    key: "egg-dinner",
    name: "Roti and egg curry",
    slot: D,
    place: "pg",
    days: MEAT_DAYS,
    items: [
      ["roti", 3],
      ["egg-curry", 1],
    ],
  },
  {
    key: "paneer-dinner",
    name: "Roti and paneer",
    slot: D,
    place: "pg",
    days: MEAT_DAYS,
    items: [
      ["roti", 3],
      ["paneer-curry", 1.5],
    ],
  },
  {
    key: "office-breakfast",
    name: "Bread, eggs and coffee",
    slot: B,
    place: "office",
    items: [
      ["black-coffee", 1],
      ["bread", 2],
      ["egg", 2],
    ],
  },
  {
    key: "office-lunch",
    name: "Office roti, rice and dal",
    slot: L,
    place: "office",
    items: [
      ["roti", 2],
      ["rice", 1],
      ["dal", 1],
      ["sabzi", 1],
      ["curd", 1],
    ],
  },
  {
    key: "office-pre-run",
    name: "Banana and coffee",
    slot: "preRun",
    place: "office",
    items: [
      ["banana", 2],
      ["black-coffee", 1],
    ],
  },
  {
    key: "office-post-run",
    name: "Eggs and curd",
    slot: "postRun",
    place: "office",
    items: [
      ["egg", 2],
      ["curd", 1],
    ],
  },
  {
    key: "office-paneer-dinner",
    name: "Office roti, dal and paneer",
    slot: D,
    place: "office",
    items: [
      ["roti", 2],
      ["dal", 1],
      ["paneer-curry", 1],
    ],
  },
  {
    key: "office-chicken-dinner",
    name: "Office roti, dal and chicken",
    slot: D,
    place: "office",
    items: [
      ["roti", 2],
      ["dal", 1],
      ["chicken-curry", 1],
    ],
  },
];
