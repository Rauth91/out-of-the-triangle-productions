import type { ImageMetadata } from "astro";
import type { Trailer } from "./trailer";

export interface StudioPerson {
  name: string;
  role: string;
  biography: string;
  portrait: ImageMetadata | null;
}

interface ProductionDestination {
  logline: string | null;
  website: string | null;
  trailer: Trailer | null;
}

interface StudioContent {
  statement: string[];
  statementApproved: boolean;
  people: StudioPerson[];
  businessEmail: string | null;
  productions: Record<"divine" | "blitches", ProductionDestination>;
}

// Nulls are intentional: the preview must never manufacture a person or destination.
export const studioContent: StudioContent = {
  statement: [
    "Out of the Triangle Productions is an independent studio developing original film and television.",
    "Our name is a point of view: look beyond the familiar, question the obvious, and make room for a different story.",
  ],
  statementApproved: false,
  people: [],
  businessEmail: null,
  productions: {
    divine: { logline: null, website: null, trailer: null },
    blitches: { logline: null, website: null, trailer: null },
  },
};

export const productionIdentity = {
  divine: { slug: "divine-intervention", title: "Divine Intervention" },
  blitches: { slug: "blitches", title: "Blitches" },
} as const;

export function seriesDestination(value: string | null): string | null {
  if (!value?.trim()) return null;
  const destination = new URL(value.trim());
  if (destination.protocol !== "https:" || destination.username || destination.password) {
    throw new Error("Series destinations must be public HTTPS URLs without credentials.");
  }
  return destination.href;
}

export function businessDestination(value: string | null): string | null {
  if (!value?.trim()) return null;
  const email = value.trim();
  if (!/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)) {
    throw new Error("Provide one valid public business email address.");
  }
  return `mailto:${encodeURIComponent(email)}`;
}
