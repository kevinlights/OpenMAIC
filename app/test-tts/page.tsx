'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function TestTTSPage() {
  const [text, setText] = useState('你好，这是一个测试。Hello, this is a test.');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>('');
  const [rate, setRate] = useState(1.0);
  const [volume, setVolume] = useState(1.0);
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (message: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${message}`]);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      addLog('❌ Web Speech API 不支持');
      return;
    }

    addLog('✅ Web Speech API 支持');

    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);
      addLog(`📢 加载到 ${availableVoices.length} 个语音`);
      
      // 自动选择一个中文语音
      const zhVoice = availableVoices.find((v) => v.lang.startsWith('zh'));
      if (zhVoice) {
        setSelectedVoice(zhVoice.voiceURI);
        addLog(`🎯 自动选择中文语音：${zhVoice.name}`);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const handleSpeak = () => {
    if (!text.trim()) {
      addLog('❌ 文本为空');
      return;
    }

    // 取消当前正在播放的语音
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.volume = volume;
    utterance.pitch = 1.0;

    if (selectedVoice) {
      const voice = voices.find((v) => v.voiceURI === selectedVoice);
      if (voice) {
        utterance.voice = voice;
        addLog(`🔊 使用语音：${voice.name} (${voice.lang})`);
      }
    }

    utterance.onstart = () => {
      addLog('▶️ 开始播放');
      setIsSpeaking(true);
    };

    utterance.onend = () => {
      addLog('⏹️ 播放结束');
      setIsSpeaking(false);
    };

    utterance.onerror = (event) => {
      addLog(`❌ 错误：${event.error}`);
      setIsSpeaking(false);
    };

    utterance.onpause = () => addLog('⏸️ 已暂停');
    utterance.onresume = () => addLog('▶️ 已继续');

    addLog(`📝 播放文本：${text.substring(0, 50)}...`);
    window.speechSynthesis.speak(utterance);
  };

  const handleStop = () => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    addLog('⏹️ 已停止');
  };

  const handlePause = () => {
    window.speechSynthesis.pause();
    addLog('⏸️ 暂停');
  };

  const handleResume = () => {
    window.speechSynthesis.resume();
    addLog('▶️ 继续');
  };

  return (
    <div className="container mx-auto max-w-4xl p-8">
      <h1 className="text-3xl font-bold mb-6">🔊 TTS 测试页面</h1>

      <div className="grid gap-6">
        {/* 状态卡片 */}
        <Card>
          <CardHeader>
            <CardTitle>状态</CardTitle>
            <CardDescription>Web Speech API 状态信息</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">API 支持</p>
                <p className="text-lg font-semibold">
                  {typeof window !== 'undefined' && window.speechSynthesis ? '✅' : '❌'}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">可用语音数</p>
                <p className="text-lg font-semibold">{voices.length}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">播放状态</p>
                <p className="text-lg font-semibold">
                  {isSpeaking ? '🔊 播放中' : '🔇 空闲'}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">当前语音</p>
                <p className="text-sm truncate">
                  {selectedVoice ? voices.find((v) => v.voiceURI === selectedVoice)?.name : '未选择'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 语音选择 */}
        <Card>
          <CardHeader>
            <CardTitle>语音选择</CardTitle>
            <CardDescription>选择要使用的语音</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label>语音</Label>
              <select
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="w-full p-2 border rounded-md"
              >
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang}) {voice.default ? '⭐' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="space-y-2">
                <Label>语速：{rate.toFixed(1)}</Label>
                <input
                  type="range"
                  min="0.1"
                  max="2.0"
                  step="0.1"
                  value={rate}
                  onChange={(e) => setRate(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label>音量：{volume.toFixed(1)}</Label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 文本输入 */}
        <Card>
          <CardHeader>
            <CardTitle>测试文本</CardTitle>
            <CardDescription>输入要播放的文本</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label>文本内容</Label>
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="输入文本..."
              />
            </div>
          </CardContent>
        </Card>

        {/* 控制按钮 */}
        <Card>
          <CardHeader>
            <CardTitle>播放控制</CardTitle>
            <CardDescription>控制语音播放</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <Button onClick={handleSpeak} disabled={isSpeaking || !text.trim()}>
                {isSpeaking ? '🔊 播放中...' : '▶️ 播放'}
              </Button>
              <Button onClick={handlePause} disabled={!isSpeaking} variant="outline">
                ⏸️ 暂停
              </Button>
              <Button onClick={handleResume} disabled={!isSpeaking} variant="outline">
                ▶️ 继续
              </Button>
              <Button onClick={handleStop} disabled={!isSpeaking} variant="destructive">
                ⏹️ 停止
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 日志 */}
        <Card>
          <CardHeader>
            <CardTitle>日志</CardTitle>
            <CardDescription>TTS 操作日志</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="bg-muted p-4 rounded-md h-64 overflow-y-auto font-mono text-sm">
              {logs.length === 0 ? (
                <p className="text-muted-foreground">暂无日志</p>
              ) : (
                logs.map((log, index) => (
                  <div key={index} className="mb-1">
                    {log}
                  </div>
                ))
              )}
            </div>
            <Button
              onClick={() => setLogs([])}
              variant="outline"
              size="sm"
              className="mt-2"
            >
              清空日志
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
