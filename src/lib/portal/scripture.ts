// Scripture references ("Isaiah 43:19 (KJV)", "1 John 4:8", "Song of Solomon 2:4")
// must never break across lines. bindScripture swaps the spaces inside each
// reference for non-breaking spaces, so it wraps as one unit. Only the 66 book
// names count, so times such as "Sunday 9:45" are left alone.

const BOOKS = [
  "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth",
  "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra",
  "Nehemiah", "Esther", "Job", "Psalms?", "Proverbs", "Ecclesiastes", "Song of Solomon",
  "Song of Songs", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel",
  "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah",
  "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians",
  "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians",
  "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James",
  "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
];

// Longest names first, so "1 John" wins over "John".
const BOOK = [...BOOKS].sort((a, b) => b.length - a.length)
  .map((b) => b.replace(/ /g, "[ \\u00a0]"))
  .join("|");

// Book, chapter:verse with an optional range or list, and an optional translation tag.
const REFERENCE = new RegExp(
  `\\b(?:${BOOK})[ \\u00a0]+\\d{1,3}:\\d{1,3}(?:[-–,]\\d{1,3}(?::\\d{1,3})?)*(?:[ \\u00a0]+\\((?:KJV|NKJV)\\))?`,
  "g",
);

const NBSP = " ";

/** The text with every scripture reference bound into one unbreakable run. */
export function bindScripture(text: string): string {
  return text.replace(REFERENCE, (ref) => ref.replace(/ +/g, NBSP));
}
