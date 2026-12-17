"use client";

// File buttons send a notice that belongs beside Lock now (the record-full
// message) up to the unlocked banner. Kept apart from the banner so the file
// buttons don't pull in its server action.
import { createContext, useContext } from "react";

export const BannerNoticeContext = createContext<((message: string) => void) | null>(null);

export function useBannerNotice() {
  return useContext(BannerNoticeContext);
}
