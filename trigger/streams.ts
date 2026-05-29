import { streams, type InferStreamType } from "@trigger.dev/sdk";

export const researchNoteStream = streams.define<string>({
  id: "research-note",
});

export const progressStream = streams.define<{ step: string; detail: string; percent: number }>({
  id: "research-progress",
});

export type ResearchNoteStreamPart = InferStreamType<typeof researchNoteStream>;
export type ProgressStreamPart = InferStreamType<typeof progressStream>;
