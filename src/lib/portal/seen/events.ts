import type { SeenSection } from "./sections";

/** Fired on window once a section has been marked seen, so the nav dots can clear. */
export const SEEN_EVENT = "portal:seen";
export type SeenDetail = { sections: SeenSection[] };
