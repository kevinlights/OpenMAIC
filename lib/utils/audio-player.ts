/**
 * Audio Player - Audio player interface
 *
 * Handles audio playback, pause, stop, and other operations
 * Supports two modes:
 * 1. Pre-generated TTS audio from IndexedDB
 * 2. Browser-native TTS via Web Speech API (fallback when no pre-generated audio)
 */

import { db } from '@/lib/utils/database';
import { createLogger } from '@/lib/logger';

const log = createLogger('AudioPlayer');

/**
 * Audio player implementation
 */
export class AudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private onEndedCallback: (() => void) | null = null;
  private muted: boolean = false;
  private volume: number = 1;
  private playbackRate: number = 1;
  
  // Browser TTS state
  private browserUtterance: SpeechSynthesisUtterance | null = null;
  private browserText: string | null = null;

  /**
   * Play audio (from IndexedDB pre-generated cache or browser TTS)
   * @param audioId Audio ID (for IndexedDB). If empty/null/undefined, skip DB lookup
   * @param text Optional text for browser TTS fallback
   * @returns true if audio started playing, false if no audio
   */
  public async play(audioId: string, text?: string): Promise<boolean> {
    try {
      // Try to get audio from database first (only if audioId is provided)
      if (audioId && audioId.trim()) {
        const audioRecord = await db.audioFiles.get(audioId);

        if (audioRecord) {
          // Use pre-generated audio
          log.info('Playing pre-generated audio:', audioId);
          return this.playGeneratedAudio(audioRecord);
        }
        log.debug('No pre-generated audio found for:', audioId);
      }

      // Fallback to browser TTS if text is provided
      if (text && text.trim()) {
        log.info('Using browser TTS for:', text.substring(0, 50));
        return this.playBrowserTTS(text);
      }

      // No audio available
      log.warn('No audio available. audioId:', audioId, 'hasText:', !!text);
      return false;
    } catch (error) {
      log.error('Failed to play audio:', error);
      throw error;
    }
  }

  /**
   * Play generated audio from blob
   */
  private async playGeneratedAudio(audioRecord: { blob: Blob }): Promise<boolean> {
    // Stop current playback
    this.stop();

    // Create audio element
    this.audio = new Audio();

    // Set audio source
    const blobUrl = URL.createObjectURL(audioRecord.blob);
    this.audio.src = blobUrl;
    if (this.muted) this.audio.volume = 0;
    else this.audio.volume = this.volume;

    // Apply playback rate
    this.audio.defaultPlaybackRate = this.playbackRate;
    this.audio.playbackRate = this.playbackRate;

    // Set ended callback
    this.audio.addEventListener('ended', () => {
      URL.revokeObjectURL(blobUrl);
      this.onEndedCallback?.();
    });

    // Play
    await this.audio.play();
    // Re-apply after play() — some browsers reset during load
    this.audio.playbackRate = this.playbackRate;
    return true;
  }

  /**
   * Play using browser TTS
   */
  private playBrowserTTS(text: string): boolean {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      log.warn('Browser TTS not supported');
      return false;
    }

    // Stop current playback
    this.stop();

    log.info('Playing browser TTS');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = this.muted ? 0 : this.volume;
    utterance.rate = this.playbackRate;
    utterance.pitch = 1.0;

    // Try to select a Chinese voice
    const voices = window.speechSynthesis.getVoices();
    const zhVoice = voices.find((v) => v.lang.startsWith('zh'));
    if (zhVoice) {
      utterance.voice = zhVoice;
      log.info('Using Chinese voice:', zhVoice.name);
    } else if (voices.length > 0) {
      utterance.voice = voices[0];
      log.info('Using default voice:', voices[0].name);
    }

    utterance.onstart = () => {
      log.info('Browser TTS started');
    };

    utterance.onend = () => {
      log.info('Browser TTS ended');
      this.browserUtterance = null;
      this.browserText = null;
      this.onEndedCallback?.();
    };

    utterance.onerror = (event) => {
      log.error('Browser TTS error:', event.error);
      this.browserUtterance = null;
      this.browserText = null;
    };

    this.browserUtterance = utterance;
    this.browserText = text;
    window.speechSynthesis.speak(utterance);
    return true;
  }

  /**
   * Pause playback
   */
  public pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  /**
   * Stop playback
   */
  public stop(): void {
    // Stop generated audio
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio = null;
    }
    
    // Stop browser TTS
    if (this.browserUtterance) {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      this.browserUtterance = null;
      this.browserText = null;
    }
    
    // Note: onEndedCallback intentionally NOT cleared here because play()
    // calls stop() internally — clearing would break the callback chain.
    // Stale callbacks are harmless: engine mode check prevents processNext().
  }

  /**
   * Resume playback
   */
  public resume(): void {
    if (this.audio?.paused) {
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch((error) => {
        log.error('Failed to resume audio:', error);
      });
    }
  }

  /**
   * Get current playback status (actively playing, not paused)
   */
  public isPlaying(): boolean {
    return this.audio !== null && !this.audio.paused;
  }

  /**
   * Whether there is active audio (playing or paused, but not ended)
   * Used to decide whether to resume playback or skip to the next line
   */
  public hasActiveAudio(): boolean {
    return this.audio !== null;
  }

  /**
   * Get current playback time (milliseconds)
   */
  public getCurrentTime(): number {
    return this.audio ? this.audio.currentTime * 1000 : 0;
  }

  /**
   * Get audio duration (milliseconds)
   */
  public getDuration(): number {
    return this.audio && !isNaN(this.audio.duration) ? this.audio.duration * 1000 : 0;
  }

  /**
   * Set playback ended callback
   */
  public onEnded(callback: () => void): void {
    this.onEndedCallback = callback;
  }

  /**
   * Set mute state (takes effect immediately on currently playing audio)
   */
  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audio) {
      this.audio.volume = muted ? 0 : this.volume;
    }
  }

  /**
   * Set volume (0-1)
   */
  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.audio && !this.muted) {
      this.audio.volume = this.volume;
    }
  }

  /**
   * Set playback speed (takes effect immediately on currently playing audio)
   */
  public setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.5, Math.min(2, rate));
    if (this.audio) {
      this.audio.playbackRate = this.playbackRate;
    }
  }

  /**
   * Destroy the player
   */
  public destroy(): void {
    this.stop();
    this.onEndedCallback = null;
  }
}

/**
 * Create an audio player instance
 */
export function createAudioPlayer(): AudioPlayer {
  return new AudioPlayer();
}
