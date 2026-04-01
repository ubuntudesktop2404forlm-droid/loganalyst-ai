import { NextResponse } from 'next/server';

const MODEL = 'llama3.1:8b';

export async function POST(request: Request) {
  try {
    const { question, context } = await request.json();

    const prompt = `Ты эксперт по DevOps и системному администрированию. Отвечай на русском языке. 

Контекст анализа:
${JSON.stringify(context, null, 2)}

Вопрос пользователя: ${question}

Дай четкий, полезный ответ по существу. Если нужно объяснить сложные моменты — используй примеры.`;

    const response = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        prompt: prompt,
        stream: false,
        options: { temperature: 0.7, num_predict: 800 }
      })
    });

    const data = await response.json();
    return NextResponse.json({ answer: data.response });
  } catch (error) {
    return NextResponse.json({ error: 'Не удалось получить ответ' }, { status: 500 });
  }
}
