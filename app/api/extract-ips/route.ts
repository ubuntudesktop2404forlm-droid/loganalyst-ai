import { NextResponse } from "next/server";
import { extractIpAndTimeStats } from "@/lib/fileParser";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const logText = typeof body.logText === "string" ? body.logText : "";

    if (!logText.trim()) {
      return NextResponse.json({ error: "Поле logText обязательно." }, { status: 400 });
    }

    const extracted = extractIpAndTimeStats(logText);
    return NextResponse.json(extracted);
  } catch (error) {
    console.error("extract-ips error:", error);
    return NextResponse.json({ error: "Ошибка извлечения IP и времени." }, { status: 500 });
  }
}
