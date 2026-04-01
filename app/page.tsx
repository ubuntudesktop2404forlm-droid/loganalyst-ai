'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { Sparkles, Upload, FileText, Trash2, Loader2, Copy, Check, Send, MessageSquare } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import ReactMarkdown from 'react-markdown';

export default function Home() {
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isFileLoading, setIsFileLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [question, setQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{role: 'user' | 'assistant', content: string}>>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [chatHistory]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    console.log('📁 onDrop вызван, файлов:', acceptedFiles.length);
    const file = acceptedFiles[0];
    
    if (!file) {
      console.log('⚠️ Нет файла');
      return;
    }
    
    console.log('📄 Файл:', file.name);
    console.log('📏 Размер:', file.size, 'байт');
    console.log('🏷️ Тип MIME:', file.type);
    console.log('🔤 Последние 4 символа имени:', file.name.slice(-4));
    
    // Проверяем расширение
    const validExtensions = ['.log', '.txt', '.conf', '.cfg', '.sql', '.json', '.yaml', '.yml', '.sh'];
    const hasValidExt = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));
    
    if (!hasValidExt && !file.type.includes('text')) {
      toast.error(`Файл "${file.name}" не поддерживается. Используйте текстовые файлы.`);
      return;
    }
    
    setFileName(file.name);
    setIsFileLoading(true);
    
    // Пробуем читать как текст
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        console.log('✅ Файл прочитан успешно!');
        console.log('📝 Длина текста:', text.length, 'символов');
        console.log('📊 Первые 100 символов:', text.substring(0, 100));
        
        if (text.length === 0) {
          toast.error('Файл пуст');
          setIsFileLoading(false);
          return;
        }
        
        setContent(text);
        toast.success(`Файл "${file.name}" загружен (${(text.length / 1024).toFixed(1)} KB)`);
      } catch (err) {
        console.error('❌ Ошибка обработки содержимого:', err);
        toast.error('Ошибка обработки файла');
      } finally {
        setIsFileLoading(false);
      }
    };
    
    reader.onerror = (e) => {
      console.error('❌ Ошибка FileReader:', e);
      console.error('❌ Тип ошибки:', reader.error?.name);
      console.error('❌ Сообщение:', reader.error?.message);
      
      setIsFileLoading(false);
      
      toast.error(`Не удалось прочитать "${file.name}" как текст. Попробуйте открыть файл в текстовом редакторе и скопировать содержимое.`);
    };
    
    // Пробуем читать с явной кодировкой UTF-8
    try {
      reader.readAsText(file, 'UTF-8');
    } catch (err) {
      console.error('❌ Ошибка при вызове readAsText:', err);
      setIsFileLoading(false);
      toast.error('Невозможно прочитать файл. Возможно, файл бинарный или повреждён.');
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'text/plain': ['.log', '.txt', '.conf', '.cfg', '.sql', '.json', '.yaml', '.yml', '.sh'],
      'application/json': ['.json'],
    },
    maxFiles: 1,
  });

  const handleAnalyze = async () => {
    console.log('🔘 handleAnalyze вызвана, content.length:', content.length);
    
    if (isFileLoading) {
      toast.error('Файл ещё загружается, подождите...');
      return;
    }
    
    if (!content.trim()) {
      toast.error('Введите лог или загрузите файл');
      return;
    }

    setIsLoading(true);
    setResult(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logText: content }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Анализ не удался');
      }

      setResult(data);
      toast.success('Анализ завершен!');
      
      setChatHistory(prev => [...prev, {
        role: 'assistant',
        content: `📊 **Анализ завершен**\n\n**Серьезность:** ${data.severity === 'critical' ? '🔴 Критическая' : data.severity === 'warning' ? '🟡 Предупреждение' : '🔵 Информация'}\n\n**Краткое описание:** ${data.summary}`
      }]);
    } catch (error) {
      console.error('Error:', error);
      toast.error(error instanceof Error ? error.message : 'Не удалось проанализировать');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAsk = async () => {
    if (!question.trim()) return;
    if (!result) {
      toast.error('Сначала выполните анализ');
      return;
    }

    setIsChatLoading(true);
    setChatHistory(prev => [...prev, { role: 'user', content: question }]);
    setQuestion('');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          question, 
          context: { content: content.substring(0, 2000), analysis: result }
        }),
      });

      const data = await response.json();
      setChatHistory(prev => [...prev, { role: 'assistant', content: data.answer }]);
    } catch (error) {
      toast.error('Не удалось получить ответ');
      setChatHistory(prev => [...prev, { role: 'assistant', content: '❌ Не удалось получить ответ. Попробуйте позже.' }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleClear = () => {
    setContent('');
    setFileName(null);
    setResult(null);
    setChatHistory([]);
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success('Скопировано!');
    setTimeout(() => setCopied(false), 2000);
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'bg-red-500/20 text-red-400 border-red-500/50';
      case 'warning': return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50';
      default: return 'bg-blue-500/20 text-blue-400 border-blue-500/50';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'critical': return '🔴';
      case 'warning': return '🟡';
      default: return '🔵';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 to-gray-900">
      <Toaster position="top-right" theme="dark" />
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <div className="bg-gradient-to-r from-purple-500 to-pink-500 p-3 rounded-2xl">
              <Sparkles className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">
            LogAnalyst AI
          </h1>
          <p className="text-gray-400 mt-2">
            AI-анализ логов, конфигов и баз данных с возможностью диалога
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Левая панель - ввод */}
          <div className="space-y-4">
            <div {...getRootProps()} className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-200 ${isDragActive ? 'border-purple-500 bg-purple-500/10' : 'border-gray-700 bg-gray-800/50 hover:border-gray-600'}`}>
              <input {...getInputProps()} />
              <Upload className="w-10 h-10 text-gray-500 mx-auto mb-2" />
              {isFileLoading ? (
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                  <p className="text-purple-400">Загрузка файла...</p>
                </div>
              ) : isDragActive ? (
                <p className="text-purple-400">Отпустите файл...</p>
              ) : (
                <div>
                  <p className="text-gray-300">Перетащите файл сюда</p>
                  <p className="text-gray-500 text-sm">логи, конфиги, SQL, JSON, YAML</p>
                </div>
              )}
              {fileName && !isFileLoading && (
                <div className="mt-2 text-sm text-green-400">
                  <FileText className="w-4 h-4 inline mr-1" />
                  {fileName}
                </div>
              )}
            </div>

            <div>
              <label className="block text-gray-300 mb-2 font-medium">Содержимое:</label>
              <textarea 
                value={content} 
                onChange={(e) => setContent(e.target.value)} 
                placeholder="Вставьте лог, конфиг, SQL запрос или любой текст для анализа..." 
                className="w-full h-64 p-4 bg-gray-900 border border-gray-700 rounded-lg text-gray-200 font-mono text-sm focus:outline-none focus:border-purple-500 resize-none" 
              />
            </div>

            <div className="flex gap-4">
              <button onClick={handleAnalyze} disabled={isLoading || isFileLoading} className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-semibold rounded-lg hover:from-purple-700 hover:to-pink-700 disabled:opacity-50 flex items-center justify-center gap-2">
                {isLoading ? <><Loader2 className="w-5 h-5 animate-spin" /> Анализирую...</> : <><Sparkles className="w-5 h-5" /> Анализировать</>}
              </button>
              <button onClick={handleClear} className="px-6 py-3 bg-gray-800 text-gray-300 font-semibold rounded-lg hover:bg-gray-700 flex items-center gap-2">
                <Trash2 className="w-5 h-5" /> Очистить
              </button>
            </div>
          </div>

          {/* Правая панель - результат и чат */}
          <div className="space-y-4">
            {result && (
              <div className="bg-gray-800/50 rounded-lg p-4 border border-gray-700 space-y-3">
                <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border ${getSeverityColor(result.severity)}`}>
                  <span>{getSeverityIcon(result.severity)}</span>
                  <span className="font-semibold uppercase text-sm">
                    {result.severity === 'critical' ? 'КРИТИЧЕСКАЯ' : result.severity === 'warning' ? 'ПРЕДУПРЕЖДЕНИЕ' : 'ИНФОРМАЦИЯ'}
                  </span>
                </div>
                <div><h3 className="text-sm font-semibold text-gray-400">📋 ОПИСАНИЕ</h3><p className="text-gray-200">{result.summary}</p></div>
                <div><h3 className="text-sm font-semibold text-gray-400">🔍 ПРИЧИНА</h3><p className="text-gray-200">{result.rootCause}</p></div>
                <div><h3 className="text-sm font-semibold text-gray-400">💡 РЕКОМЕНДАЦИИ</h3><ul className="list-disc list-inside text-gray-200 space-y-1">{result.recommendations?.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul></div>
                <div><h3 className="text-sm font-semibold text-gray-400">⚡ КОМАНДА ДЛЯ ИСПРАВЛЕНИЯ</h3><div className="relative"><pre className="bg-gray-950 text-green-400 p-2 rounded text-sm overflow-x-auto">{result.commandToFix}</pre><button onClick={() => copyToClipboard(result.commandToFix)} className="absolute top-1 right-1 p-1 bg-gray-700 rounded text-xs">{copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}</button></div></div>
              </div>
            )}

            {/* Чат */}
            <div className="bg-gray-800/50 rounded-lg border border-gray-700 overflow-hidden">
              <div className="bg-gray-900/50 px-4 py-2 border-b border-gray-700 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-purple-400" />
                <span className="text-sm font-medium text-gray-300">Вопросы по анализу (на русском)</span>
              </div>
              
              <div className="h-64 overflow-y-auto p-3 space-y-3">
                {chatHistory.length === 0 ? (
                  <div className="text-center text-gray-500 text-sm py-8">
                    💬 Задайте вопрос по результатам анализа
                  </div>
                ) : (
                  chatHistory.map((msg, i) => (
                    <div key={i} className={`p-2 rounded-lg ${msg.role === 'user' ? 'bg-purple-600/20 ml-8' : 'bg-gray-700/30 mr-8'}`}>
                      <span className="text-xs font-bold text-gray-400">{msg.role === 'user' ? '👤 Вы' : '🤖 AI'}</span>
                      <div className="text-sm text-gray-200 mt-1 prose prose-sm max-w-none">
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                    </div>
                  ))
                )}
                {isChatLoading && (
                  <div className="bg-gray-700/30 p-2 rounded-lg mr-8">
                    <span className="text-xs font-bold text-gray-400">🤖 AI</span>
                    <div className="flex gap-1 mt-1">
                      <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                      <span className="text-sm text-gray-400">Думаю...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
              
              <div className="p-3 border-t border-gray-700 flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAsk()}
                  placeholder="Спросите о причинах, исправлении, оптимизации..."
                  className="flex-1 p-2 bg-gray-900 border border-gray-700 rounded-lg text-gray-200 text-sm focus:outline-none focus:border-purple-500"
                  disabled={!result}
                />
                <button
                  onClick={handleAsk}
                  disabled={isChatLoading || !result || !question.trim()}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  Отправить
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}