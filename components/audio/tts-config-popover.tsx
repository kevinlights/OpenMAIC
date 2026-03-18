'use client';

import { useState, useRef, useCallback, useMemo } from 'react';
import { Volume2, Play, Loader2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useSettingsStore } from '@/lib/store/settings';
import { getTTSVoices } from '@/lib/audio/constants';

/** Extract the English name from voice name format "ChineseName (English)" */
function getVoiceDisplayName(name: string, lang: string): string {
  if (lang === 'en-US') {
    const match = name.match(/\(([^)]+)\)/);
    return match ? match[1] : name;
  }
  return name;
}

export function TtsConfigPopover() {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const ttsEnabled = useSettingsStore((s) => s.ttsEnabled);
  const setTTSEnabled = useSettingsStore((s) => s.setTTSEnabled);
  const ttsProviderId = useSettingsStore((s) => s.ttsProviderId);
  const ttsVoice = useSettingsStore((s) => s.ttsVoice);
  const ttsProvidersConfig = useSettingsStore((s) => s.ttsProvidersConfig);
  const setTTSVoice = useSettingsStore((s) => s.setTTSVoice);

  const voices = getTTSVoices(ttsProviderId);
  const localizedVoices = useMemo(
    () =>
      voices.map((v) => ({
        ...v,
        displayName: getVoiceDisplayName(v.name, locale),
      })),
    [voices, locale],
  );

  const pillCls =
    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all cursor-pointer select-none whitespace-nowrap border';

  const handlePreview = useCallback(async () => {
    console.log('[TTS Preview] handlePreview called', { ttsProviderId, ttsVoice, previewing });
    
    if (previewing) {
      // Stop current playback
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      // Cancel browser TTS if it's speaking
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        console.log('[TTS Preview] Stopping current playback');
        window.speechSynthesis.cancel();
      }
      setPreviewing(false);
      return;
    }

    // Handle browser-native TTS client-side
    if (ttsProviderId === 'browser-native-tts') {
      console.log('[TTS Preview] Using browser-native TTS');
      setPreviewing(true);
      try {
        if (typeof window === 'undefined') {
          console.error('[TTS Preview] window is undefined');
          throw new Error('Window is undefined');
        }
        
        if (!window.speechSynthesis) {
          console.error('[TTS Preview] speechSynthesis not available');
          throw new Error('Web Speech API not supported');
        }

        console.log('[TTS Preview] Web Speech API available');

        // Wait for voices to load
        let voices = window.speechSynthesis.getVoices();
        console.log('[TTS Preview] Initial voices count:', voices.length);
        
        if (voices.length === 0) {
          console.log('[TTS Preview] Waiting for voices to load...');
          await new Promise<void>((resolve) => {
            window.speechSynthesis!.onvoiceschanged = () => {
              voices = window.speechSynthesis!.getVoices();
              console.log('[TTS Preview] Voices loaded:', voices.length);
              resolve();
            };
            setTimeout(() => {
              console.log('[TTS Preview] Voice loading timeout');
              resolve();
            }, 500);
          });
        }

        const testText = '你好，欢迎来到 AI 课堂！让我们一起学习吧。';
        const utterance = new SpeechSynthesisUtterance(testText);
        utterance.volume = 1.0;
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        console.log('[TTS Preview] Created utterance');

        // Select voice
        console.log('[TTS Preview] Looking for voice:', ttsVoice);
        const selectedVoice = voices.find((v) => {
          const matches = v.voiceURI === ttsVoice || v.lang.startsWith('zh');
          if (matches) {
            console.log('[TTS Preview] Found matching voice:', v.name, v.voiceURI, v.lang);
          }
          return matches;
        });
        
        if (selectedVoice) {
          utterance.voice = selectedVoice;
          console.log('[TTS Preview] Using selected voice:', selectedVoice.name);
        } else if (voices.length > 0) {
          utterance.voice = voices[0];
          console.log('[TTS Preview] Using first available voice:', voices[0].name);
        } else {
          console.warn('[TTS Preview] No voices available, using default');
        }

        utterance.onstart = () => {
          console.log('[TTS Preview] ⯀ Started speaking');
        };

        utterance.onend = () => {
          console.log('[TTS Preview] ⏹ Finished speaking');
          setPreviewing(false);
          audioRef.current = null;
        };

        utterance.onerror = (event) => {
          console.error('[TTS Preview] ❌ Error:', event.error, event);
          setPreviewing(false);
          audioRef.current = null;
        };

        audioRef.current = { pause: () => window.speechSynthesis.cancel() } as HTMLAudioElement;
        console.log('[TTS Preview] ▶️ Calling speechSynthesis.speak()');
        window.speechSynthesis.speak(utterance);
        console.log('[TTS Preview] speak() called successfully');
      } catch (error) {
        console.error('[TTS Preview] ❌ Failed:', error);
        setPreviewing(false);
        audioRef.current = null;
      }
      return;
    }

    // Server-side TTS providers
    console.log('[TTS Preview] Using server-side TTS:', ttsProviderId);
    setPreviewing(true);
    try {
      const providerConfig = ttsProvidersConfig[ttsProviderId];
      const res = await fetch('/api/generate/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: '你好，欢迎来到 AI 课堂！让我们一起学习吧。',
          audioId: 'preview',
          ttsProviderId: ttsProviderId,
          ttsVoice: ttsVoice,
          ttsApiKey: providerConfig?.apiKey,
          ttsBaseUrl: providerConfig?.baseUrl,
        }),
      });

      if (!res.ok) throw new Error('TTS failed');

      const data = await res.json();
      if (data.base64) {
        const audio = new Audio(`data:audio/${data.format || 'mp3'};base64,${data.base64}`);
        audioRef.current = audio;
        audio.onended = () => {
          setPreviewing(false);
          audioRef.current = null;
        };
        audio.onerror = () => {
          setPreviewing(false);
          audioRef.current = null;
        };
        await audio.play();
      }
    } catch (error) {
      console.error('[TTS Preview] Server TTS failed:', error);
      setPreviewing(false);
      audioRef.current = null;
    }
  }, [ttsProviderId, ttsVoice, ttsProvidersConfig, previewing]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              className={cn(
                pillCls,
                ttsEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-700/50'
                  : 'border-border/50 text-muted-foreground/70 hover:text-foreground hover:bg-muted/60',
              )}
            >
              <Volume2 className="size-3.5" />
              {ttsEnabled && (
                <span className="max-w-[60px] truncate">
                  {localizedVoices.find((v) => v.id === ttsVoice)?.displayName || ttsVoice}
                </span>
              )}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{t('toolbar.ttsHint')}</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-[280px] p-0">
        {/* Header with toggle */}
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-border/40">
          <Volume2
            className={cn(
              'size-4 shrink-0',
              ttsEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
            )}
          />
          <span
            className={cn('flex-1 text-sm font-medium', !ttsEnabled && 'text-muted-foreground')}
          >
            {t('toolbar.ttsTitle')}
          </span>
          <Switch
            checked={ttsEnabled}
            onCheckedChange={setTTSEnabled}
            className="scale-[0.85] origin-right"
          />
        </div>

        {/* Config body */}
        {ttsEnabled && (
          <div className="px-3.5 py-3 space-y-3">
            {/* Voice + Preview row */}
            <div className="flex items-center gap-2">
              <Select value={ttsVoice} onValueChange={setTTSVoice}>
                <SelectTrigger className="h-7 text-xs flex-1 min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {localizedVoices.map((v) => (
                    <SelectItem key={v.id} value={v.id} className="text-xs">
                      {v.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <button
                onClick={handlePreview}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-all shrink-0',
                  previewing
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {previewing ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Play className="size-3" />
                )}
                {previewing ? t('toolbar.ttsPreviewing') : t('toolbar.ttsPreview')}
              </button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
