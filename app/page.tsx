"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import ReactMarkdown from "react-markdown";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { decodeArrayBufferToUtf8 } from "@/lib/encoding";

type AnalysisResult = {
  severity: "critical" | "warning" | "info";
  summary: string;
  rootCause: string;
  recommendations: string[];
  commandToFix: string;
  ipStats: Array<{
    ip: string;
    count: number;
    firstSeen: string | null;
    lastSeen: string | null;
    eventType: string;
  }>;
  timeStats: {
    totalTimestamps: number;
    firstSeen: string | null;
    lastSeen: string | null;
    byDay: Record<string, number>;
  };
};

type ChatItem = {
  role: "user" | "assistant";
  content: string;
};

const TEXT_EXTENSIONS = [
  ".log",
  ".txt",
  ".conf",
  ".cfg",
  ".json",
  ".yaml",
  ".yml",
  ".sh",
  ".sql",
  ".dockerfile",
];
const BINARY_EXTENSIONS = [".wtmp", ".btmp"];

function getFileType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (BINARY_EXTENSIONS.some((ext) => lower.endsWith(ext))) return "utmp";
  if (lower.endsWith(".dockerfile") || lower === "dockerfile") return "dockerfile";
  if (lower.endsWith(".conf") || lower.endsWith(".cfg")) return "config";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".sh")) return "shell";
  if (lower.endsWith(".json")) return "json";
  return "text";
}

export default function Home() {
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [detectedEncoding, setDetectedEncoding] = useState<string>("utf-8");
  const [isFileLoading, setIsFileLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [question, setQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatItem[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isBinary = BINARY_EXTENSIONS.some((ext) => lower.endsWith(ext));

    setFileName(file.name);
    setSelectedFile(file);
    setResult(null);

    if (isBinary) {
      setContent("");
      setDetectedEncoding("binary");
      toast.success(`Бинарный файл "${file.name}" выбран. Парсинг будет на сервере.`);
      return;
    }

    setIsFileLoading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const decoded = decodeArrayBufferToUtf8(arrayBuffer);
      setContent(decoded.text);
      setDetectedEncoding(decoded.detectedEncoding);
      toast.success(`Файл "${file.name}" загружен, кодировка: ${decoded.detectedEncoding}`);
    } catch (error) {
      console.error(error);
      toast.error("Не удалось прочитать файл.");
    } finally {
      setIsFileLoading(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    multiple: false,
  });

  const handleAnalyze = async () => {
    if (isFileLoading) {
      toast.error("Файл еще загружается.");
      return;
    }
    if (!content.trim() && !selectedFile) {
      toast.error("Добавьте файл или вставьте текст.");
      return;
    }

    setIsLoading(true);
    setResult(null);
    try {
      let response: Response;
      const fileType = fileName ? getFileType(fileName) : "text";

      if (selectedFile && BINARY_EXTENSIONS.some((ext) => selectedFile.name.toLowerCase().endsWith(ext))) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("fileType", fileType);
        if (content.trim()) formData.append("logText", content);
        response = await fetch("/api/analyze", { method: "POST", body: formData });
      } else {
        response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logText: content, fileType }),
        });
      }

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Анализ не выполнен.");

      setResult(data);
      setChatHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Анализ завершен.\n\n**Severity:** ${data.severity}\n\n${data.summary}`,
        },
      ]);
      toast.success("Анализ завершен.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка анализа.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExtractIps = async () => {
    if (!content.trim()) {
      toast.error("Нужен текст для извлечения IP и времени.");
      return;
    }
    setIsExtracting(true);
    try {
      const response = await fetch("/api/extract-ips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logText: content }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Ошибка извлечения.");
      setResult((prev) => {
        const fallback: AnalysisResult = prev ?? {
          severity: "info",
          summary: "Только статистика IP и времени",
          rootCause: "Анализ через LLM не выполнялся",
          recommendations: ["Запустите полный анализ для рекомендаций."],
          commandToFix: "-",
          ipStats: [],
          timeStats: { totalTimestamps: 0, firstSeen: null, lastSeen: null, byDay: {} },
        };
        return { ...fallback, ipStats: data.ipStats, timeStats: data.timeStats };
      });
      toast.success("Статистика IP и времени обновлена.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка извлечения.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAsk = async () => {
    if (!question.trim()) return;
    if (!result) {
      toast.error("Сначала выполните анализ.");
      return;
    }

    const currentQuestion = question;
    setQuestion("");
    setChatHistory((prev) => [...prev, { role: "user", content: currentQuestion }]);
    setIsChatLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: currentQuestion,
          context: { logText: content.slice(0, 10000), analysis: result, chatHistory },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Ошибка чата.");
      setChatHistory((prev) => [...prev, { role: "assistant", content: data.answer }]);
    } catch (error) {
      setChatHistory((prev) => [
        ...prev,
        { role: "assistant", content: "Не удалось получить ответ от AI." },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleClear = () => {
    setContent("");
    setFileName(null);
    setSelectedFile(null);
    setDetectedEncoding("utf-8");
    setResult(null);
    setQuestion("");
    setChatHistory([]);
  };

  const ipRows = useMemo(() => result?.ipStats ?? [], [result]);

  const severityBadge = useMemo(() => {
    if (!result) return "bg-slate-700 text-slate-200";
    if (result.severity === "critical") return "bg-red-500/20 text-red-300";
    if (result.severity === "warning") return "bg-yellow-500/20 text-yellow-300";
    return "bg-blue-500/20 text-blue-300";
  }, [result]);

  async function copyToClipboard(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Скопировано.");
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <Toaster position="top-right" theme="dark" />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-semibold">LogAnalyst AI</h1>
            <p className="mt-1 text-sm text-slate-400">
              Анализ логов, бинарных `wtmp/btmp`, конфигов и диалог с AI
            </p>
          </div>
          <Sparkles className="h-8 w-8 text-violet-400" />
        </div>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div
              {...getRootProps()}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition ${
                isDragActive
                  ? "border-violet-400 bg-violet-500/10"
                  : "border-slate-700 bg-slate-900 hover:border-slate-500"
              }`}
            >
              <input {...getInputProps()} />
              <Upload className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm text-slate-300">
                Drag-and-drop: `log`, `txt`, `conf`, `json`, `yaml`, `sh`, `sql`, `Dockerfile`, `wtmp`, `btmp`
              </p>
              {fileName && (
                <p className="mt-2 inline-flex items-center gap-2 text-sm text-emerald-300">
                  <FileText className="h-4 w-4" />
                  {fileName} ({detectedEncoding})
                </p>
              )}
            </div>

            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Вставьте лог или содержимое файла..."
              className="h-72 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-sm outline-none focus:border-violet-500"
            />

            <div className="flex flex-wrap gap-3">
              <button
                onClick={handleAnalyze}
                disabled={isLoading || isFileLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 font-medium hover:bg-violet-500 disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Анализировать
              </button>
              <button
                onClick={handleExtractIps}
                disabled={isExtracting || isFileLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 font-medium hover:bg-sky-600 disabled:opacity-50"
              >
                {isExtracting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                IP и время
              </button>
              <button
                onClick={handleClear}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 font-medium hover:bg-slate-700"
              >
                <Trash2 className="h-4 w-4" />
                Очистить
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {result ? (
              <div className="rounded-xl border border-slate-700 bg-slate-900 p-4">
                <span className={`rounded-md px-2 py-1 text-xs font-semibold uppercase ${severityBadge}`}>
                  {result.severity}
                </span>
                <p className="mt-3 text-sm text-slate-200">{result.summary}</p>
                <p className="mt-3 text-sm text-slate-300">
                  <strong>Root cause:</strong> {result.rootCause}
                </p>
                <div className="mt-3">
                  <p className="text-sm font-medium text-slate-300">Рекомендации</p>
                  <ul className="mt-1 list-inside list-disc text-sm text-slate-300">
                    {result.recommendations.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="mt-3">
                  <p className="text-sm font-medium text-slate-300">Команда</p>
                  <div className="relative mt-1 rounded-lg bg-slate-950 p-2 pr-9 font-mono text-xs text-emerald-300">
                    {result.commandToFix}
                    <button
                      onClick={() => copyToClipboard(result.commandToFix)}
                      className="absolute right-2 top-2 text-slate-300 hover:text-white"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-400">
                <AlertCircle className="mb-2 h-4 w-4" />
                Результат анализа появится здесь.
              </div>
            )}

            <div className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold">Статистика IP</h2>
              <div className="max-h-56 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400">
                    <tr>
                      <th className="pb-2">IP</th>
                      <th className="pb-2">Count</th>
                      <th className="pb-2">Type</th>
                      <th className="pb-2">First</th>
                      <th className="pb-2">Last</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ipRows.length === 0 ? (
                      <tr>
                        <td className="py-2 text-slate-500" colSpan={5}>
                          Нет данных
                        </td>
                      </tr>
                    ) : (
                      ipRows.map((row) => (
                        <tr key={row.ip} className="border-t border-slate-800">
                          <td className="py-2 pr-2 font-mono">{row.ip}</td>
                          <td className="py-2 pr-2">{row.count}</td>
                          <td className="py-2 pr-2">{row.eventType}</td>
                          <td className="py-2 pr-2">{row.firstSeen ?? "-"}</td>
                          <td className="py-2">{row.lastSeen ?? "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-900">
              <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-2 text-sm font-medium">
                <MessageSquare className="h-4 w-4 text-violet-300" />
                Чат по анализу
              </div>
              <div className="h-64 space-y-3 overflow-y-auto p-3">
                {chatHistory.length === 0 ? (
                  <p className="text-sm text-slate-500">После анализа задайте вопрос по инциденту.</p>
                ) : (
                  chatHistory.map((item, index) => (
                    <div
                      key={index}
                      className={`rounded-lg p-2 text-sm ${
                        item.role === "user" ? "ml-8 bg-violet-600/20" : "mr-8 bg-slate-800"
                      }`}
                    >
                      <ReactMarkdown>{item.content}</ReactMarkdown>
                    </div>
                  ))
                )}
                {isChatLoading && (
                  <div className="mr-8 rounded-lg bg-slate-800 p-2 text-sm text-slate-400">
                    <Loader2 className="inline h-4 w-4 animate-spin" /> Думаю...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
              <div className="flex gap-2 border-t border-slate-800 p-3">
                <input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void handleAsk();
                  }}
                  placeholder="Почему это произошло и как исправить?"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-violet-500"
                />
                <button
                  onClick={handleAsk}
                  disabled={isChatLoading || !question.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm hover:bg-violet-500 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Отправить
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}