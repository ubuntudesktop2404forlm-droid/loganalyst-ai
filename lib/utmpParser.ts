export type UtmpRecordType = 2 | 7 | 8 | number;

export type ParsedUtmpRecord = {
  utType: UtmpRecordType;
  utTypeLabel: "LOGIN_PROCESS" | "USER_PROCESS" | "DEAD_PROCESS" | "OTHER";
  utPid: number;
  utLine: string;
  utUser: string;
  utHost: string;
  timestamp: number | null;
  isoTime: string | null;
};

const RECORD_SIZE = 384;

function readCString(buffer: Buffer, offset: number, length: number): string {
  const raw = buffer.subarray(offset, offset + length);
  const nullIndex = raw.indexOf(0);
  const slice = nullIndex === -1 ? raw : raw.subarray(0, nullIndex);
  return slice.toString("utf-8").trim();
}

function getTypeLabel(utType: number): ParsedUtmpRecord["utTypeLabel"] {
  if (utType === 2) return "LOGIN_PROCESS";
  if (utType === 7) return "USER_PROCESS";
  if (utType === 8) return "DEAD_PROCESS";
  return "OTHER";
}

export function parseUtmpBuffer(buffer: Buffer): ParsedUtmpRecord[] {
  const records: ParsedUtmpRecord[] = [];
  const completeBytes = buffer.length - (buffer.length % RECORD_SIZE);

  for (let offset = 0; offset < completeBytes; offset += RECORD_SIZE) {
    const utType = buffer.readInt16LE(offset);
    const utPid = buffer.readInt32LE(offset + 4);
    const utLine = readCString(buffer, offset + 8, 32);
    const utUser = readCString(buffer, offset + 44, 32);
    const utHost = readCString(buffer, offset + 76, 256);
    const tvSec = buffer.readInt32LE(offset + 340);
    const tvUsec = buffer.readInt32LE(offset + 344);
    const timestamp = tvSec > 0 ? tvSec * 1000 + Math.floor(tvUsec / 1000) : null;

    records.push({
      utType,
      utTypeLabel: getTypeLabel(utType),
      utPid,
      utLine,
      utUser,
      utHost,
      timestamp,
      isoTime: timestamp ? new Date(timestamp).toISOString() : null,
    });
  }

  return records;
}
