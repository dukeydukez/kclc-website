// 2027 Consecration Fast: content from Marty Lampkin's guide, matching the
// printed guide in public/fast/. Edit both together.

export const GUIDE_PDF = "/fast/KCLC-2027-Consecration-Fast-Guide.pdf";
export const GUIDE_PDF_SIZE = "3 MB";
export const GUIDE_PAGES = 23;
export const PRINT_NOTE = "To save ink, print pages 2 to 22.";

export const DATES = "Monday, January 4 to Sunday, January 10, 2027";

export const SCRIPTURE = {
  text: "Write the vision, and make it plain upon tables, that he may run that readeth it.",
  ref: "Habakkuk 2:2 (KJV)",
} as const;

export const DAY_FACTS = [
  { time: "6 am to 6 pm", label: "Complete fast", body: "No food or drink." },
  { time: "After 6 pm", label: "Liquid fast", body: "You can continue with juices, soups, herbal teas and water." },
  { time: "6 am · noon · 6 pm", label: "Prayer calls", body: "Every day of the fast: morning, midday and evening. Kingsway will share how to join." },
] as const;

export interface FastDay {
  readonly weekday: string;
  readonly date: number;
  readonly juice: string;
  readonly soup: string;
  readonly img: number;
}

export const WEEK: readonly FastDay[] = [
  { weekday: "Mon", date: 4, juice: "Orange-Pineapple Sunrise Juice", soup: "Jamaican Pumpkin Soup", img: 1 },
  { weekday: "Tue", date: 5, juice: "Beet, Orange and Lime Juice", soup: "Red Pea Soup", img: 2 },
  { weekday: "Wed", date: 6, juice: "Pineapple and Ginger Cooler", soup: "Mediterranean Lentil Soup", img: 3 },
  { weekday: "Thu", date: 7, juice: "Tropical Mango, Orange and Pineapple Juice", soup: "Ital Vegetable Soup", img: 4 },
  { weekday: "Fri", date: 8, juice: "Watermelon, Lime and Mint Juice", soup: "Roasted Tomato and Red Pepper Soup", img: 5 },
  { weekday: "Sat", date: 9, juice: "Cucumber, Pineapple and Lime Green Juice", soup: "Lentil and Carrot Soup", img: 6 },
  { weekday: "Sun", date: 10, juice: "Sorrel Hibiscus Juice", soup: "Sweet Potato, Corn and Coconut Soup", img: 7 },
];

// Allowed after 6 pm. Same list as "Liquids to include" in the guide.
export const LIQUIDS_IN = [
  "Water",
  "Herbal teas",
  "Freshly squeezed fruit juices (orange, pineapple, beet, carrot)",
  "Vegan / vegetarian soups",
  "Vegan / vegetarian stews",
] as const;

export const LAYING_DOWN = [
  { title: "Meat & fish", body: "Beef, lamb, pork, poultry and fish." },
  { title: "Dairy & eggs", body: "Milk, cheese, cream, butter and eggs." },
  { title: "Sweeteners", body: "Sugar, raw sugar, syrups, molasses and cane juice." },
  { title: "Leavened bread", body: "Including Ezekiel Bread, and baked goods." },
  { title: "Refined & processed", body: "White rice, white flour, additives and artificial preservatives." },
  { title: "Deep-fried", body: "Potato chips, French fries and corn chips." },
  { title: "Solid fats", body: "Shortening, margarine, lard and foods high in fat." },
  { title: "Some drinks", body: "Coffee, caffeinated teas, carbonated drinks, energy drinks and alcohol." },
] as const;

export const HEALTH_NOTE =
  "If you have health issues, consult your healthcare professional for advice before committing to any fasting guidelines.";
