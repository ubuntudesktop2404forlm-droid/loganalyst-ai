import { ParsedUtmpRecord } from "@/lib/utmpParser";

export type EventType =
  | "SSH"
  | "HTTP"
  | "FTP"
  | "DB"
  | "Firewall"
  | "Failed login"
  | "Other";

export type IpStat = {
  ip: string;
  count: number;
  firstSeen: string | null;
  lastSeen: string | null;
  eventType: EventType;
};

export type TimeStat = {
  totalTimestamps: number;
  firstSeen: string | null;
  lastSeen: string | null;
  byDay: Record<string, number>;
};

type SeenMeta = {
  count: number;
  firstSeen: number | null;
  lastSeen: number | null;
  eventType: EventType;
};

const IPV4_REGEX =
  /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const IPV6_REGEX =
  /\b(?:[A-Fa-f0-9]{1,4}:){2,7}[A-Fa-f0-9]{1,4}\b|\b::1\b|\b(?:[A-Fa-f0-9]{1,4}:){1,7}:\b/g;

const TIMESTAMP_PATTERNS: RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\b/g,
  /\b\d{2}\/\d{2}\/\d{4}[ T]\d{2}:\d{2}:\d{2}\b/g,
  /\b\d{10}\b/g,
  /\b\d{13}\b/g,
];

function detectEventType(line: string): EventType {
  const lower = line.toLowerCase();
  if (lower.includes("failed password") || lower.includes("authentication failure")) return "Failed login";
  if (lower.includes("ssh") || lower.includes("sshd")) return "SSH";
  if (lower.includes("http") || lower.includes("nginx") || lower.includes("apache")) return "HTTP";
  if (lower.includes("ftp")) return "FTP";
  if (lower.includes("postgres") || lower.includes("mysql") || lower.includes("sql")) return "DB";
  if (lower.includes("firewall") || lower.includes("iptables") || lower.includes("ufw")) return "Firewall";
  return "Other";
}

function parseTimestamp(raw: string): number | null {
  if (/^\d{13}$/.test(raw)) return Number(raw);
  if (/^\d{10}$/.test(raw)) return Number(raw) * 1000;

  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatTimestamp(ts: number | null): string | null {
  return ts ? new Date(ts).toISOString() : null;
}

export function extractIpAndTimeStats(text: string): {
  ipStats: IpStat[];
  timeStats: TimeStat;
  uniqueIPs: string[];
} {
  const ipMeta = new Map<string, SeenMeta>();
  const allTimestamps: number[] = [];
  const byDay: Record<string, number> = {};
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const ipv4s = line.match(IPV4_REGEX) ?? [];
    const ipv6s = line.match(IPV6_REGEX) ?? [];
    const ips = [...ipv4s, ...ipv6s];
    if (ips.length === 0) continue;

    let lineTimestamps: number[] = [];
    for (const pattern of TIMESTAMP_PATTERNS) {
      const matches = line.match(pattern) ?? [];
      for (const match of matches) {
        const ts = parseTimestamp(match);
        if (ts) {
          lineTimestamps.push(ts);
          allTimestamps.push(ts);
          const day = new Date(ts).toISOString().slice(0, 10);
          byDay[day] = (byDay[day] ?? 0) + 1;
        }
      }
    }

    if (lineTimestamps.length === 0) {
      lineTimestamps = [null as unknown as number];
    }

    const eventType = detectEventType(line);

    for (const ip of ips) {
      const current = ipMeta.get(ip) ?? {
        count: 0,
        firstSeen: null,
        lastSeen: null,
        eventType,
      };

      current.count += 1;
      if (current.eventType === "Other" && eventType !== "Other") {
        current.eventType = eventType;
      }

      for (const ts of lineTimestamps) {
        if (!ts) continue;
        if (!current.firstSeen || ts < current.firstSeen) current.firstSeen = ts;
        if (!current.lastSeen || ts > current.lastSeen) current.lastSeen = ts;
      }

      ipMeta.set(ip, current);
    }
  }

  const ipStats: IpStat[] = [...ipMeta.entries()]
    .map(([ip, meta]) => ({
      ip,
      count: meta.count,
      firstSeen: formatTimestamp(meta.firstSeen),
      lastSeen: formatTimestamp(meta.lastSeen),
      eventType: meta.eventType,
    }))
    .sort((a, b) => b.count - a.count);

  const sortedTs = allTimestamps.sort((a, b) => a - b);
  const timeStats: TimeStat = {
    totalTimestamps: allTimestamps.length,
    firstSeen: sortedTs.length > 0 ? new Date(sortedTs[0]).toISOString() : null,
    lastSeen: sortedTs.length > 0 ? new Date(sortedTs[sortedTs.length - 1]).toISOString() : null,
    byDay,
  };

  return {
    ipStats,
    timeStats,
    uniqueIPs: ipStats.map((item) => item.ip),
  };
}

export function stringifyUtmpRecords(records: ParsedUtmpRecord[]): string {
  return records
    .map((record) => {
      return [
        `type=${record.utTypeLabel}(${record.utType})`,
        `pid=${record.utPid}`,
        `line=${record.utLine || "-"}`,
        `user=${record.utUser || "-"}`,
        `host=${record.utHost || "-"}`,
        `time=${record.isoTime || "-"}`,
      ].join(" | ");
    })
    .join("\n");
}
