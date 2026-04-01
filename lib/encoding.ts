import jschardet from "jschardet";

const ENCODING_ALIASES: Record<string, string> = {
  "utf-8": "utf-8",
  utf8: "utf-8",
  "windows-1251": "windows-1251",
  cp1251: "windows-1251",
  "win-1251": "windows-1251",
  "koi8-r": "koi8-r",
  koi8r: "koi8-r",
  "iso-8859-1": "iso-8859-1",
  latin1: "iso-8859-1",
};

export type DetectedEncoding = {
  encoding: string;
  confidence: number;
};

function normalizeEncodingName(input?: string | null): string {
  if (!input) {
    return "utf-8";
  }

  const normalized = input.trim().toLowerCase();
  return ENCODING_ALIASES[normalized] ?? normalized;
}

export function detectEncodingFromBytes(bytes: Uint8Array): DetectedEncoding {
  const result = jschardet.detect(bytes);
  return {
    encoding: normalizeEncodingName(result.encoding),
    confidence: typeof result.confidence === "number" ? result.confidence : 0,
  };
}

export function decodeArrayBufferToUtf8(buffer: ArrayBuffer): {
  text: string;
  detectedEncoding: string;
  confidence: number;
} {
  const bytes = new Uint8Array(buffer);
  const detected = detectEncodingFromBytes(bytes);
  const selectedEncoding = detected.encoding || "utf-8";

  try {
    const decoded = new TextDecoder(selectedEncoding).decode(bytes);
    return {
      text: decoded,
      detectedEncoding: selectedEncoding,
      confidence: detected.confidence,
    };
  } catch {
    const fallback = new TextDecoder("utf-8").decode(bytes);
    return {
      text: fallback,
      detectedEncoding: "utf-8",
      confidence: 0,
    };
  }
}

export function decodeBufferToUtf8(buffer: Buffer): {
  text: string;
  detectedEncoding: string;
  confidence: number;
} {
  const detected = detectEncodingFromBytes(new Uint8Array(buffer));
  const selectedEncoding = detected.encoding || "utf-8";

  try {
    const decoded = new TextDecoder(selectedEncoding).decode(buffer);
    return {
      text: decoded,
      detectedEncoding: selectedEncoding,
      confidence: detected.confidence,
    };
  } catch {
    return {
      text: buffer.toString("utf-8"),
      detectedEncoding: "utf-8",
      confidence: 0,
    };
  }
}
