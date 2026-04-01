import { NextResponse } from 'next/server';

const MODEL = 'llama3.1:8b';

export async function POST(request: Request) {
  try {
    const { logText } = await request.json();

    if (!logText || typeof logText !== 'string' || logText.trim().length === 0) {
      return NextResponse.json(
        { error: 'Log text is required.' },
        { status: 400 }
      );
    }

    const prompt = `You are a system administrator. Analyze this log and return ONLY JSON without any extra text.

Log:
${logText}

Output format:
{
  "severity": "critical|warning|info",
  "summary": "Short description of the problem",
  "rootCause": "Likely cause",
  "recommendations": ["Step 1", "Step 2", "Step 3"],
  "commandToFix": "concrete command to fix"
}`;

    const response = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        prompt: prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 1000 }
      })
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Ollama service error: ${response.status}` },
        { status: 500 }
      );
    }

    const data = await response.json();
    let result;

    try {
      const jsonMatch = data.response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('No JSON found');
      }
    } catch (parseError) {
      result = {
        severity: 'info',
        summary: 'Failed to parse AI response',
        rootCause: data.response.substring(0, 300),
        recommendations: ['Check if the model returned valid JSON.'],
        commandToFix: 'ollama pull ' + MODEL
      };
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
