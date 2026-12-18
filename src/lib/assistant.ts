import { z } from "zod";

export const ASSISTANT_MAX_CHARS = 1000;
export const ASSISTANT_MAX_TURNS = 20;

export type AssistantMessage = { role: "user" | "assistant"; content: string };

/** The conversation sent to the assistant: bounded turns and length, and the last turn is the patient's question. */
export const assistantInput = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(4000),
  })).min(1).max(ASSISTANT_MAX_TURNS)
    .refine((m) => m[m.length - 1]?.role === "user", "The last message must be the patient's question")
    .refine((m) => (m[m.length - 1]?.content.length ?? 0) <= ASSISTANT_MAX_CHARS, `Questions are limited to ${ASSISTANT_MAX_CHARS} characters`),
});

export const ASSISTANT_SUGGESTIONS = [
  "What does my latest report mean?",
  "What is a head CT scan and is it safe?",
  "What symptoms and warning signs should I watch for?",
  "What remedies and care help with my report's finding?",
];
