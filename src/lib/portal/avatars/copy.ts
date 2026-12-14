// What the picture editor and its actions say. Canadian English, no em dashes.
export const AVATAR_COPY = {
  unsupported: "This photo format isn’t supported. Try a JPEG or PNG.",
  tooBig: "This photo is over 10 MB. Try a smaller one.",
  notSaved: "We couldn’t save the picture. Please try again.",
  notRemoved: "We couldn’t remove the picture. Please try again.",
  notAllowed: "You don’t have access to change this picture. If you’re signed in, confirm your two-step code and try again.",
  notStarted: "We couldn’t start the upload. Please try again.",
  uploadFailed: "The upload didn’t finish. Check your connection and try again.",
  saved: "Picture saved.",
  removed: "Picture removed.",
  brokenOwn: "Your picture is saved but couldn’t load. Try refreshing, or replace it.",
  brokenAdmin: "Their picture is saved but couldn’t load. Try refreshing, or replace it.",
} as const;
