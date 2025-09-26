
import type { VoiceTone } from '../types';

class TextToSpeechService {
    private voices: SpeechSynthesisVoice[] = [];
    private selectedVoice: SpeechSynthesisVoice | null = null;
    private isMuted: boolean = false;
    private currentTone: VoiceTone = 'normal';

    constructor() {
        // Bind the method to ensure 'this' is correct when used as an event handler
        this.loadVoices = this.loadVoices.bind(this);
        this.loadVoices();
        if (typeof window.speechSynthesis !== 'undefined') {
            window.speechSynthesis.onvoiceschanged = this.loadVoices;
        }
    }

    private loadVoices() {
        if (typeof window.speechSynthesis === 'undefined') {
            console.warn("Speech Synthesis not supported by this browser.");
            return;
        }
        this.voices = window.speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
    }

    getAvailableVoices(): SpeechSynthesisVoice[] {
        if (this.voices.length === 0) {
            this.loadVoices();
        }
        return this.voices;
    }
    
    setVoice(voiceURI: string): boolean {
        const voice = this.voices.find(v => v.voiceURI === voiceURI);
        if (voice) {
            this.selectedVoice = voice;
            return true;
        }
        console.warn(`TTS voice not found for URI: ${voiceURI}`);
        return false;
    }

    setTone(tone: VoiceTone): void {
        this.currentTone = tone;
    }

    speak(text: string) {
        if (this.isMuted || !this.selectedVoice || !text || typeof window.speechSynthesis === 'undefined') {
            return;
        }

        // Cancel any previous speech to avoid overlap and queuing
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = this.selectedVoice;
        
        // Apply tone modifications
        switch (this.currentTone) {
            case 'softer':
                utterance.rate = 1.0;
                utterance.pitch = 1.1;
                break;
            case 'harsher':
                utterance.rate = 0.8;
                utterance.pitch = 0.6;
                break;
            case 'robotic':
                utterance.rate = 0.9;
                utterance.pitch = 0.4;
                break;
            case 'normal':
            default:
                utterance.rate = 0.9; // Slightly slower for a more commanding, deliberate tone
                utterance.pitch = 0.8; // Slightly lower pitch for authority
                break;
        }

        window.speechSynthesis.speak(utterance);
    }
    
    cancel() {
        if (typeof window.speechSynthesis !== 'undefined') {
            window.speechSynthesis.cancel();
        }
    }

    setMuted(muted: boolean) {
        this.isMuted = muted;
        if (muted) {
            this.cancel();
        }
    }
}

// Export a singleton instance so state is shared across the app
export const ttsEngine = new TextToSpeechService();
