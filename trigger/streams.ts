import { streams, type InferStreamType } from "@trigger.dev/sdk";
import type { ProgressEvent } from "@/lib/types";

export const researchNoteStream = streams.define<string>({
  id: "research-note",
});

export const progressStream = streams.define<ProgressEvent>({
  id: "research-progress",
});

export type ResearchNoteStreamPart = InferStreamType<typeof researchNoteStream>;
export type ProgressStreamPart = InferStreamType<typeof progressStream>;
