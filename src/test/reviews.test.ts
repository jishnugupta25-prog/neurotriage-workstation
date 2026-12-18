import { describe, expect, it } from "vitest";
import { reviewSchema, reviewerName } from "@/lib/reviews";
import { assistantInput, ASSISTANT_MAX_CHARS } from "@/lib/assistant";

describe("website reviews", () => {
  const ok = { rating: 4, review: "Clear report and quick result.", displayName: "" };
  it("accepts 1 to 5 whole stars only", () => {
    expect(reviewSchema.safeParse(ok).success).toBe(true);
    for (const rating of [0, 6, 3.5]) expect(reviewSchema.safeParse({ ...ok, rating }).success).toBe(false);
  });
  it("needs a written review of 10 to 500 characters", () => {
    expect(reviewSchema.safeParse({ ...ok, review: "Too short" }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...ok, review: "x".repeat(501) }).success).toBe(false);
  });
  it("hides the author unless a display name was chosen", () => {
    expect(reviewerName(null)).toBe("Verified patient");
    expect(reviewerName("  ")).toBe("Verified patient");
    expect(reviewerName("Asha R.")).toBe("Asha R.");
  });
});

describe("assistant input", () => {
  it("must end with the patient's question and stay within the length limit", () => {
    expect(assistantInput.safeParse({ messages: [{ role: "user", content: "What is a CT scan?" }] }).success).toBe(true);
    expect(assistantInput.safeParse({ messages: [{ role: "assistant", content: "Hello" }] }).success).toBe(false);
    expect(assistantInput.safeParse({ messages: [{ role: "user", content: "x".repeat(ASSISTANT_MAX_CHARS + 1) }] }).success).toBe(false);
    expect(assistantInput.safeParse({ messages: [] }).success).toBe(false);
  });
});
