import { ImageResponse } from "next/og";
import { createResearchPlan } from "@/lib/dimensions";
import { synthesizeSeededNote } from "@/lib/demo-data";
import { getNote } from "@/lib/note-store";
import { normalizeResearchNoteForDisplay } from "@/lib/research-note-format";

export const runtime = "nodejs";
export const alt = "Trigger.dev stock research note";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ticker = id.split("-")[1]?.toUpperCase() || "TICKER";
  const note = normalizeResearchNoteForDisplay(
    (await getNote(id)) ?? synthesizeSeededNote(createResearchPlan(ticker, "quality of earnings"))
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f7f5ef",
          color: "#171717",
          padding: 56,
          fontFamily: "Arial",
          border: "12px solid #171717",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, fontWeight: 700 }}>
          <span>Trigger.dev Stock Research Agent</span>
          <span>{note.ticker}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 54, fontWeight: 900, lineHeight: 1.05, marginBottom: 28 }}>
            {note.focus}
          </div>
          <div style={{ background: "#fffdf8", border: "4px solid #171717", padding: 28, fontSize: 30, lineHeight: 1.35 }}>
            {note.riskFactorDiff.slice(0, 210)}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24 }}>
          <span>Human-gated parallel SEC filing workflow</span>
          <span>Durable execution demo</span>
        </div>
      </div>
    ),
    size
  );
}
