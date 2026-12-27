export type Nutrition = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export type Confidence = "low" | "medium" | "high";

/** A row of my foods table: nutrition for one portion, such as 1 roti or 1 katori. */
export type Food = {
  id: number;
  name: string;
  aliases: string[];
  unit: string;
  gramsPerUnit: number;
  /** Weighed before cooking, like oats, so a cooked weight can't be compared with it. */
  isDry: boolean;
  perUnit: Nutrition;
};

/** Where an item's nutrition came from. */
export type ItemSource = "table" | "model" | "me";

/** One food in a meal. `quantity` is what I ate, and nutrition is for one unit. */
export type MealItem = {
  name: string;
  quantity: number;
  unit: string;
  gramsPerUnit: number | null;
  /** Null until I fill in the numbers for a food that isn't in the table. */
  perUnit: Nutrition | null;
  /** What was on the plate, when I left some of it. */
  servedQuantity: number | null;
  confidence: Confidence;
  question: string | null;
  source: ItemSource;
};

export const NO_FOOD: Nutrition = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
