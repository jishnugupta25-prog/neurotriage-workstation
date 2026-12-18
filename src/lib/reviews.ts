import { z } from "zod";

export const REVIEW_MIN = 10;
export const REVIEW_MAX = 500;
export const NAME_MAX = 40;

/** A patient's rating of the website: 1–5 whole stars, a short written review, and an optional public name. */
export const reviewSchema = z.object({
  rating: z.number().int("Choose a star rating").min(1, "Choose a star rating").max(5, "Choose a star rating"),
  review: z.string().trim().min(REVIEW_MIN, `Write at least ${REVIEW_MIN} characters`).max(REVIEW_MAX, `Keep it under ${REVIEW_MAX} characters`),
  displayName: z.string().trim().max(NAME_MAX, `Keep the name under ${NAME_MAX} characters`),
});

/** Reviews never show who wrote them unless the patient chose a display name. */
export function reviewerName(displayName: string | null | undefined): string {
  const name = displayName?.trim();
  return name ? name : "Verified patient";
}
