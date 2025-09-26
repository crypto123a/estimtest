
import type { DeviceCommand } from '../types';

type Mode = 'Pulse' | 'Wave' | 'Throb' | 'Bounce' | 'Flutter' | 'Random' | string;

export class AudioEngine {
    private audioCtx: AudioContext | null = null;
    private mainGain: GainNode | null = null;
    private leftGain: GainNode | null = null;
    private rightGain: GainNode | null = null;
    private oscillator: OscillatorNode | null = null;
    private lfo: OscillatorNode | null = null;
    private lfoGain: GainNode | null = null;
    private isStarted = false;
    private isMuted = false;
    private currentCommand: DeviceCommand | null = null;

    private async init() {
        if (!this.audioCtx) {
            this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        if (this.audioCtx.state === 'suspended') {
            await this.audioCtx.resume();
        }
    }

    async start() {
        if (this.isStarted) return;
        await this.init();
        if (!this.audioCtx) return;

        this.mainGain = this.audioCtx.createGain();
        this.mainGain.gain.value = this.isMuted ? 0 : 1;
        this.mainGain.connect(this.audioCtx.destination);
        
        const merger = this.audioCtx.createChannelMerger(2);
        merger.connect(this.mainGain);

        this.leftGain = this.audioCtx.createGain();
        this.leftGain.connect(merger, 0, 0);

        this.rightGain = this.audioCtx.createGain();
        this.rightGain.connect(merger, 0, 1);
        
        this.oscillator = this.audioCtx.createOscillator();
        this.oscillator.type = 'sine';
        this.oscillator.frequency.setValueAtTime(120, this.audioCtx.currentTime); 
        
        this.oscillator.connect(this.leftGain);
        this.oscillator.connect(this.rightGain);

        this.oscillator.start();
        this.isStarted = true;
    }

    stop() {
        if (!this.isStarted || !this.audioCtx) return;
        this.oscillator?.stop();
        this.lfo?.stop();
        this.mainGain?.disconnect();

        this.oscillator = null;
        this.lfo = null;
        this.lfoGain = null;
        this.mainGain = null;
        this.leftGain = null;
        this.rightGain = null;
        
        this.isStarted = false;
    }

    setMuted(muted: boolean) {
        this.isMuted = muted;
        if (this.mainGain && this.audioCtx) {
            this.mainGain.gain.setValueAtTime(muted ? 0 : 1, this.audioCtx.currentTime);
        }
    }
    
    silence() {
        if (!this.isStarted || !this.leftGain || !this.rightGain || !this.audioCtx) {
            return;
        }
        // Clear LFO
        if (this.lfo) {
            this.lfo.stop();
            this.lfo.disconnect();
            this.lfoGain?.disconnect();
            this.lfo = null;
            this.lfoGain = null;
        }
        // Ramp down gain to 0
        this.leftGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.rightGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.leftGain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.2);
        this.rightGain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.2);
        // Reset oscillator frequency
        this.oscillator?.frequency.linearRampToValueAtTime(120, this.audioCtx.currentTime + 0.2);
    }
    
    playEdgeSignal() {
        if (!this.isStarted || !this.leftGain || !this.rightGain || !this.oscillator || !this.audioCtx) {
            return;
        }
        
        if (this.lfo) {
            this.lfo.stop();
            this.lfo.disconnect();
            this.lfoGain?.disconnect();
        }

        this.oscillator.frequency.linearRampToValueAtTime(400, this.audioCtx.currentTime + 0.1);

        const maxGain = 0.3;
        this.leftGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.rightGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.leftGain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.1);
        this.rightGain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.1);

        this.lfo = this.audioCtx.createOscillator();
        this.lfo.type = 'square';
        this.lfo.frequency.setValueAtTime(8, this.audioCtx.currentTime);

        this.lfoGain = this.audioCtx.createGain();
        this.lfoGain.gain.value = maxGain;

        this.lfo.connect(this.lfoGain);
        this.lfoGain.connect(this.leftGain.gain);
        this.lfoGain.connect(this.rightGain.gain);
        this.lfo.start();
    }

    setCommand(command: DeviceCommand) {
        if (!this.isStarted || !this.leftGain || !this.rightGain || !this.audioCtx || !this.oscillator) {
            this.currentCommand = command;
            return;
        }

        this.oscillator.frequency.linearRampToValueAtTime(120, this.audioCtx.currentTime + 0.2);

        const maxGain = 0.4;
        this.leftGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.rightGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.leftGain.gain.linearRampToValueAtTime((command.levelA ?? 0) / 100 * maxGain, this.audioCtx.currentTime + 0.1);
        this.rightGain.gain.linearRampToValueAtTime((command.levelB ?? 0) / 100 * maxGain, this.audioCtx.currentTime + 0.1);

        // Clear previous LFO
        if (this.lfo) {
            this.lfo.stop();
            this.lfo.disconnect();
            this.lfoGain?.disconnect();
            this.lfo = null;
            this.lfoGain = null;
        }
        
        this.lfoGain = this.audioCtx.createGain();
        this.lfo = this.audioCtx.createOscillator();
        this.lfo.connect(this.lfoGain);
        
        const lfoTargetGain = this.mainGain; // Or connect to individual channel gains if desired
        if (!lfoTargetGain) return;
        
        // This logic is flawed, LFO should modulate gain, not be added.
        // Re-implementing LFO connection to gain parameters directly
        this.lfoGain.connect(this.leftGain.gain);
        this.lfoGain.connect(this.rightGain.gain);


        switch (command.mode) {
            case 'Pulse':
                this.lfo.type = 'square';
                this.lfo.frequency.setValueAtTime(2, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.5;
                break;
            case 'Wave':
                this.lfo.type = 'sine';
                this.lfo.frequency.setValueAtTime(0.8, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.4;
                break;
            case 'Throb':
                this.lfo.type = 'sine';
                this.lfo.frequency.setValueAtTime(0.4, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.5;
                break;
            case 'Bounce':
                 this.lfo.type = 'sawtooth';
                this.lfo.frequency.setValueAtTime(1.5, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.3;
                break;
            case 'Flutter':
                 this.lfo.type = 'triangle';
                this.lfo.frequency.setValueAtTime(10, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.15;
                break;
             case 'Random':
                 this.lfo.type = 'square';
                this.lfo.frequency.setValueAtTime(5, this.audioCtx.currentTime);
                this.lfoGain.gain.value = maxGain * 0.4;
                break;
            default:
                // No LFO for a steady mode
                this.lfo.disconnect();
                this.lfoGain.disconnect();
                this.currentCommand = command;
                return; // Return early as LFO doesn't need to be started
        }
        this.lfo.start();
        this.currentCommand = command;
    }
}
