import { NextResponse } from "next/server";
import { lookup as lookupMimeType } from "mime-types";
import { decodeBufferToUtf8 } from "@/lib/encoding";
import { extractIpAndTimeStats, stringifyUtmpRecords } from "@/lib/fileParser";
import { parseUtmpBuffer } from "@/lib/utmpParser";

const MODEL = "llama3.1:8b";

type AnalyzeRequestData = {
  logText: string;
  fileType?: string;
  fileName?: string;
  source: "json" | "multipart";
};

function parseJsonFromText<T>(text: string): T | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

function isUtmpLikeFile(fileName: string, mimeType: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".wtmp") || lower.endsWith(".btmp") || mimeType.includes("application/octet-stream");
}

async function parseRequest(request: Request): Promise<AnalyzeRequestData> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    const fileType = typeof formData.get("fileType") === "string" ? String(formData.get("fileType")) : undefined;
    const directLogText =
      typeof formData.get("logText") === "string" ? String(formData.get("logText")) : undefined;

    if (directLogText?.trim()) {
      return { logText: directLogText, fileType, source: "multipart" };
    }

    if (!file || !(file instanceof File)) {
      throw new Error("В multipart/form-data передайте поле file или logText.");
    }

    const fileName = file.name || "uploaded_file";
    const extMime = lookupMimeType(fileName) || "";
    const mimeType = file.type || extMime || "application/octet-stream";
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (isUtmpLikeFile(fileName, mimeType)) {
      const records = parseUtmpBuffer(buffer);
      return {
        logText: stringifyUtmpRecords(records),
        fileType: fileType || "utmp",
        fileName,
        source: "multipart",
      };
    }

    const decoded = decodeBufferToUtf8(buffer);
    return {
      logText: decoded.text,
      fileType: fileType || mimeType || "text",
      fileName,
      source: "multipart",
    };
  }

  const body = await request.json();
  return {
    logText: typeof body.logText === "string" ? body.logText : "",
    fileType: typeof body.fileType === "string" ? body.fileType : undefined,
    source: "json",
  };
}

export async function POST(request: Request) {
  try {
    const payload = await parseRequest(request);

    if (!payload.logText || payload.logText.trim().length === 0) {
      return NextResponse.json({ error: "Log text is required." }, { status: 400 });
    }

    const extracted = extractIpAndTimeStats(payload.logText);
    const prompt = `Ты эксперт по кибербезопасности, Linux и анализу логов.
Тип входного файла: ${payload.fileType ?? "unknown"}.
Источник: ${payload.source}.

Проанализируй данные и верни СТРОГО JSON без markdown и комментариев:
{
  "severity": "critical|warning|info",
  "summary": "Краткое описание проблемы на русском",
  "rootCause": "Наиболее вероятная причина",
  "recommendations": ["Рекомендация 1", "Рекомендация 2", "Рекомендация 3"],
  "commandToFix": "Одна полезная команда или набор команд"
}

Доп. контекст (IP и время):
${JSON.stringify(extracted, null, 2)}

Лог/данные:
${payload.logText.slice(0, 24000)}`;

    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        stream: false,
        format: "json",
        options: { temperature: 0.2, num_predict: 1200 },
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: `Ollama service error: ${response.status}` }, { status: 500 });
    }

    const data = await response.json();
    const aiResult = parseJsonFromText<{
      severity?: string;
      summary?: string;
      rootCause?: string;
      recommendations?: string[];
      commandToFix?: string;
    }>(String(data.response ?? ""));

    const result = {
      severity:
        aiResult?.severity === "critical" || aiResult?.severity === "warning" || aiResult?.severity === "info"
          ? aiResult.severity
          : "info",
      summary: aiResult?.summary || "Анализ завершен. Явных критичных индикаторов не найдено.",
      rootCause: aiResult?.rootCause || "Недостаточно контекста для точного определения причины.",
      recommendations:
        Array.isArray(aiResult?.recommendations) && aiResult.recommendations.length > 0
          ? aiResult.recommendations
          : ["Проверьте журнал вручную и сопоставьте события по времени."],
      commandToFix: aiResult?.commandToFix || "journalctl -xe",
      ipStats: extracted.ipStats,
      timeStats: extracted.timeStats,
      uniqueIPs: extracted.uniqueIPs,
      sourceFileType: payload.fileType ?? "text",
      sourceFileName: payload.fileName ?? null,
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error("API error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
