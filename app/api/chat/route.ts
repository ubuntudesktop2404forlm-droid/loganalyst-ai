import { NextResponse } from "next/server";

const MODEL = "llama3.1:8b";

export async function POST(request: Request) {
  try {
    const { question, context } = await request.json();

    if (typeof question !== "string" || !question.trim()) {
      return NextResponse.json({ error: "Вопрос обязателен." }, { status: 400 });
    }

    const prompt = `Ты эксперт по DevOps, SIEM и расследованию инцидентов.
Отвечай только на русском языке, по делу, структурировано и безопасно.
Если данных не хватает, явно укажи это.

Контекст анализа:
${JSON.stringify(context ?? {}, null, 2)}

Вопрос пользователя:
${question}`;

    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        stream: false,
        options: { temperature: 0.4, num_predict: 1000 },
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: `Ошибка Ollama: ${response.status}` }, { status: 500 });
    }

    const data = await response.json();
    return NextResponse.json({ answer: String(data.response ?? "Нет ответа от модели.") });
  } catch (error) {
    console.error("chat api error:", error);
    return NextResponse.json({ error: "Не удалось получить ответ" }, { status: 500 });
  }
}
