/**
 * The services a person can request on /connect. The form sends the labels,
 * and /api/contact accepts only these, so keep both sides on this one list.
 */
export const SERVICES = [
  { id: "counselling", label: "Pastoral Counselling", description: "One-on-one spiritual guidance and support" },
  { id: "marriage", label: "Marriage Counselling", description: "Pre-marital and marriage support" },
  { id: "grief", label: "Grief & Bereavement Support", description: "Walking with you through loss" },
  { id: "prayer", label: "Personal Prayer", description: "Dedicated prayer with a ministry leader" },
  { id: "baptism", label: "Baptism", description: "Ready to take the next step in your faith" },
  { id: "dedication", label: "Child Dedication", description: "Dedicate your child before the Lord" },
  { id: "space-rental", label: "Space Rental", description: "Rent our facilities for your event" },
  { id: "funeral", label: "Funeral / Memorial Service", description: "Honouring your loved one" },
  { id: "wedding", label: "Wedding Ceremony", description: "Celebrate your union at Kingsway" },
  { id: "hospital", label: "Hospital / Home Visit", description: "We come to you when you can’t come to us" },
  { id: "other", label: "Other", description: "Something else we can help with" },
] as const;

export const SERVICE_LABELS = SERVICES.map((s) => s.label);
