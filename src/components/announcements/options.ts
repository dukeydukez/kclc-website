import type { ChoiceOption } from "./ui";
import { AUDIO_TYPES, DESIGN_TYPES, PLACEMENTS, type Placement } from "@/lib/announcements/schema";

export type DesignChoice = "have" | "need" | "none";
export type AudioChoice = "script" | "recorded" | "none";

export const PLACEMENT_OPTIONS: ChoiceOption<Placement>[] = [
  { value: "screens", label: PLACEMENTS.screens, description: "Shown on the screens before and after service" },
  { value: "spoken", label: PLACEMENTS.spoken, description: "Read from the Kingsway stage during announcements" },
  { value: "social", label: PLACEMENTS.social, description: "Instagram, Facebook and YouTube" },
  { value: "web", label: PLACEMENTS.web, description: "The KCLC website or email newsletter" },
];

export const DESIGN_OPTIONS: ChoiceOption<DesignChoice>[] = [
  { value: "have", label: "I have a design", description: "Upload your flyer, graphic or short video" },
  { value: "need", label: "I need a design", description: "Tell us what you have in mind" },
  { value: "none", label: "No graphic needed", description: "Spoken or text only" },
];

export const AUDIO_OPTIONS: ChoiceOption<AudioChoice>[] = [
  { value: "script", label: "I’ll write a script", description: "The media team will voice it" },
  { value: "recorded", label: "I recorded audio", description: "Upload your voice note or recording" },
  { value: "none", label: "No voiceover", description: "The host will mention it" },
];

export const MINISTRY_SUGGESTIONS = [
  "Children’s Ministry",
  "Youth Ministry",
  "Men’s Ministry",
  "Women’s Ministry",
  "Prison Ministry",
  "Worship Team",
  "Outreach",
  "Hospitality",
  "Media Team",
  "Church Office",
];

export const DESIGN_ACCEPT = ".jpg,.jpeg,.png,.webp,.heic,.pdf,.mp4,.mov";
export const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,.heic,.pdf";
export const AUDIO_ACCEPT = ".mp3,.m4a,.wav,.aac,audio/*";
export const IMAGE_TYPES = DESIGN_TYPES.filter((t) => !t.startsWith("video/"));
export { AUDIO_TYPES, DESIGN_TYPES };
