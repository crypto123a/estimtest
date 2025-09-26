

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { generateNextStep } from './services/geminiService';
import { AudioEngine } from './services/audioEngine';
import * as handy from './services/handyService';
import { getSessionHistory, saveSession, clearHistory } from './services/historyService';
import { ttsEngine } from './services/ttsService';
import { mistressData } from './services/mistressData';
import type { SessionStep, SessionContext, SessionPhase, SessionRecord, MistressKey, VoiceTone } from './types';

const SpeakerWaveIcon: React.FC<{className?: string}> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
    </svg>
);

const SpeakerXMarkIcon: React.FC<{className?: string}> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
    </svg>
);

const PauseIcon: React.FC<{className?: string}> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
    </svg>
);

const MicrophoneIcon: React.FC<{className?: string}> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m12 0v-1.5a6 6 0 0 0-12 0v1.5m12 0v-1.5a6 6 0 0 0-6-6v-1.5a1.5 1.5 0 0 0-3 0v1.5a6 6 0 0 0-6 6v1.5m6 7.5h.008v.008H12v-.008Z" />
    </svg>
);

const Loader: React.FC = () => (
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-pink-500"></div>
);

// Declare SpeechRecognition types for cross-browser compatibility
declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
    }
}

const CalibrationVisualizer: React.FC<{ mode: 'estim' | 'handy', value: string }> = ({ mode, value }) => {
    const numericValue = parseInt(value, 10) || 0;
    const intensity = Math.min(100, Math.max(0, numericValue)) / 100; // Normalized to 0-1

    if (mode === 'estim') {
        const pulseDuration = Math.max(0.2, 1.5 - intensity * 1.3).toFixed(2);
        const pulseScale = (1 + intensity * 0.25).toFixed(2);
        const orbStyle: React.CSSProperties = {
            animationName: 'visualizer-pulse',
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-in-out',
            animationDuration: `${pulseDuration}s`,
            transform: `scale(${pulseScale})`,
        };
        return (
            <div className="flex justify-center items-center gap-8 h-24 mb-4">
                <div className="w-16 h-16 rounded-full bg-pink-500/60" style={orbStyle}></div>
                <div className="w-16 h-16 rounded-full bg-cyan-500/60" style={orbStyle}></div>
            </div>
        );
    }

    if (mode === 'handy') {
        const strokeDuration = Math.max(0.15, 2 - intensity * 1.85).toFixed(2);
        const puckStyle: React.CSSProperties = {
            animationName: 'visualizer-stroke',
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-in-out',
            animationDuration: `${strokeDuration}s`,
        };
        return (
            <div className="h-24 flex justify-center items-center mb-4">
                <div className="w-4 h-full bg-gray-700 rounded-full relative overflow-hidden">
                    <div className="w-full h-4 bg-cyan-400 rounded-full absolute top-0" style={puckStyle}></div>
                </div>
            </div>
        );
    }

    return null;
};


const App: React.FC = () => {
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [sessionPhase, setSessionPhase] = useState<SessionPhase>('idle');
    const [currentStep, setCurrentStep] = useState<SessionStep | null>(null);
    const [calibrationInput, setCalibrationInput] = useState<string>('');
    const [sessionContext, setSessionContext] = useState<SessionContext>({
        step: 0,
        lastCommand: null,
        threshold: null,
        contract: null,
        userJustEdged: false,
        mistress: null,
        duration: null,
        maxSteps: null,
        obedienceScore: 0,
        userAnswer: '',
    });
    const [isMuted, setIsMuted] = useState<boolean>(false);
    const [isPausedByUser, setIsPausedByUser] = useState<boolean>(false);
    const audioEngineRef = useRef<AudioEngine | null>(null);
    const pauseTimeoutRef = useRef<number | null>(null);
    const [lastUserAnswer, setLastUserAnswer] = useState<string | null>(null);


    // State for session history
    const [view, setView] = useState<'main' | 'history'>('main');
    const [sessionHistory, setSessionHistory] = useState<SessionRecord[]>([]);
    const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);
    const [maxIntensity, setMaxIntensity] = useState<{ a: number, b: number }>({ a: 0, b: 0 });
    
    // State for voice input
    const [isListening, setIsListening] = useState<boolean>(false);
    const [isSpeechRecognitionSupported, setIsSpeechRecognitionSupported] = useState<boolean>(false);
    const [interimTranscript, setInterimTranscript] = useState<string>('');
    const recognitionRef = useRef<any | null>(null);
    const silenceTimerRef = useRef<number | null>(null);
    const currentTranscriptRef = useRef<string>('');
    
    // State for connection mode and Handy
    const [connectionMode, setConnectionMode] = useState<'none' | 'estim' | 'handy'>('none');
    const [handyKey, setHandyKey] = useState<string>('');
    const [isConnectingHandy, setIsConnectingHandy] = useState<boolean>(false);
    const [handyConnectionError, setHandyConnectionError] = useState<string | null>(null);

    // State for Text-to-Speech
    const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
    const [isVoiceMuted, setIsVoiceMuted] = useState<boolean>(true);
    const [voiceTone, setVoiceTone] = useState<VoiceTone>('normal');

    // State for Edge feature
    const [edgePauseRemaining, setEdgePauseRemaining] = useState(0);
    const edgeTimerRef = useRef<number | null>(null);

    // State for mistress selection
    const [selectedMistress, setSelectedMistress] = useState<MistressKey | null>(null);
    const [mistressImageUrl, setMistressImageUrl] = useState<string>('');
    
    // State for duration selection
    const [durationSelection, setDurationSelection] = useState<'user' | 'mistress'>('user');
    const [durationInput, setDurationInput] = useState<string>('15');


    if (!audioEngineRef.current) {
        audioEngineRef.current = new AudioEngine();
    }
    const audioEngine = audioEngineRef.current;

    useEffect(() => {
        const bgElement = document.getElementById('animated-bg');
        if (bgElement) {
            bgElement.classList.add('visible');
        }
        // Populate handy key from local storage on mount
        const storedKey = handy.getConnectionKey();
        if (storedKey) {
            setHandyKey(storedKey);
        }
    }, []);

    // Effect to set up SpeechRecognition
    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            setIsSpeechRecognitionSupported(true);
            const recognition = new SpeechRecognition();
            recognition.continuous = true; // Keep listening even after pauses
            recognition.interimResults = true; // Get results as the user speaks
            recognition.lang = 'en-US';
            recognitionRef.current = recognition;
        }
    }, []);
    
    // Effect to setup TTS
    useEffect(() => {
        const initTTS = () => {
            const voices = ttsEngine.getAvailableVoices();
            if (voices.length > 0) {
                setAvailableVoices(voices);

                const savedURI = localStorage.getItem('synara_voice_uri');
                const savedMutedSetting = localStorage.getItem('synara_voice_muted');
                const savedTone = localStorage.getItem('synara_voice_tone') as VoiceTone | null;

                // Muted by default on first load, otherwise respect saved setting.
                const shouldBeMuted = savedMutedSetting ? savedMutedSetting === 'true' : true;
                const initialTone = savedTone || 'normal';

                let voiceToSet = voices.find(v => v.voiceURI === savedURI) || voices.find(v => v.name.includes('Google') && v.name.includes('Female')) || voices[0];
                
                if (voiceToSet) {
                    setSelectedVoiceURI(voiceToSet.voiceURI);
                    ttsEngine.setVoice(voiceToSet.voiceURI);
                }
                
                setIsVoiceMuted(shouldBeMuted);
                ttsEngine.setMuted(shouldBeMuted);
                
                setVoiceTone(initialTone);
                ttsEngine.setTone(initialTone);

            } else {
                setTimeout(initTTS, 100);
            }
        };
        initTTS();
    }, []);

    // Effect to speak dialogue
    useEffect(() => {
        if (currentStep?.dialogue && !isVoiceMuted) {
             // Introduce a small delay to prevent conflicts with the SpeechRecognition API ending.
            const speakTimeout = setTimeout(() => {
                ttsEngine.speak(currentStep.dialogue);
            }, 100);

            return () => clearTimeout(speakTimeout);
        }
    }, [currentStep?.dialogue, isVoiceMuted]);

    useEffect(() => {
        const bgElement = document.getElementById('animated-bg');
        if (!bgElement) return;

        const animationClasses = ['idle', 'calibration', 'running', 'end'];
        bgElement.classList.remove(...animationClasses);

        switch (sessionPhase) {
            case 'idle':
            case 'setup':
            case 'setup_duration':
            case 'setup_calibration_choice':
                bgElement.classList.add('idle');
                break;
            case 'calibration_threshold_start':
            case 'calibration_threshold_wait':
            case 'calibration_contract_start':
            case 'calibration_contract_wait':
                 bgElement.classList.add('calibration');
                break;
            case 'session_running':
            case 'session_question_asked':
            case 'session_evaluating_answer':
            case 'session_listening_for_answer':
            case 'session_paused_by_ai':
            case 'session_paused_by_user':
            case 'session_edging':
                 bgElement.classList.add('running');
                break;
            case 'session_end':
                bgElement.classList.add('end');
                break;
            default:
                bgElement.classList.add('idle');
                break;
        }
    }, [sessionPhase]);

    const fetchNextStep = useCallback(async (phase: SessionPhase, context: SessionContext) => {
        if (!context.mistress) {
             setError("A Mistress must be selected.");
            return null;
        }
        if (connectionMode === 'none') {
            setError("A connection method must be selected.");
            return null;
        }
        setIsLoading(true);
        setError(null);
        try {
            const mistressName = mistressData[context.mistress].name;
            const result = await generateNextStep(phase, context, mistressName, connectionMode);
            return result;
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
            return null;
        } finally {
            setIsLoading(false);
        }
    }, [connectionMode]);

    // Effect for Audio E-Stim
    useEffect(() => {
        const manageAudio = async () => {
            if (connectionMode !== 'estim') {
                audioEngine.stop();
                return;
            }
            const isSessionActive = (sessionPhase === 'session_running' || sessionPhase === 'session_evaluating_answer') && !isPausedByUser;
            
            if (isSessionActive && currentStep?.command && currentStep.command.levelA !== undefined) {
                setMaxIntensity(prev => ({
                    a: Math.max(prev.a, currentStep.command!.levelA!),
                    b: Math.max(prev.b, currentStep.command!.levelB!),
                }));
                await audioEngine.start();
                audioEngine.setCommand(currentStep.command);
            } else if (sessionPhase !== 'session_edging') { // Don't stop if we're in the middle of the edge signal
                 audioEngine.silence();
            }
        };
        manageAudio();
    }, [sessionPhase, currentStep, audioEngine, isPausedByUser, connectionMode]);
    
    // Effect for The Handy
    useEffect(() => {
        const manageHandy = async () => {
            if (connectionMode !== 'handy') return;

            const isSessionActive = (sessionPhase === 'session_running' || sessionPhase === 'session_evaluating_answer') && !isPausedByUser;
            try {
                if (isSessionActive && currentStep?.command) {
                     await handy.sendCommand(currentStep.command);
                } else if (sessionPhase !== 'session_edging') {
                    await handy.stop();
                }
            } catch (err) {
                setError(err instanceof Error ? `Handy Error: ${err.message}` : 'An unknown error occurred with The Handy.');
            }
        };
        manageHandy();
    }, [sessionPhase, currentStep, isPausedByUser, connectionMode]);

    const handleAction = useCallback(async (contextOverride?: Partial<SessionContext>) => {
        if (isPausedByUser) return;
        
        const contextForNextStep = { ...sessionContext, ...contextOverride };
        let nextPhase: SessionPhase;

        switch (sessionPhase) {
            case 'idle':
                nextPhase = 'setup';
                break;
            case 'setup':
                setSessionPhase('setup_duration');
                return; 
            case 'setup_duration':
                setSessionPhase('setup_calibration_choice');
                return;
            case 'setup_calibration_choice': // This phase now waits for button press, not the main action handler
                 return;
            case 'calibration_threshold_start':
                const thresholdDialogue = connectionMode === 'handy'
                    ? "Set your device to a slow, comfortable pace you could maintain indefinitely. This is your Threshold. Enter the speed percentage below and confirm."
                    : "Set your device to the lowest level where you can just begin to feel it. This is your Threshold. Enter the level number below and confirm.";
                setCurrentStep({ dialogue: thresholdDialogue, command: null, mistressMood: 'evaluating', action: null, sessionLengthInSteps: null, obedienceScoreChange: 0 });
                setSessionPhase('calibration_threshold_wait');
                return;
            case 'calibration_threshold_wait':
                const threshold = parseInt(calibrationInput, 10);
                if (!isNaN(threshold) && threshold > 0 && threshold <= 100) {
                    setCalibrationInput('');
                    nextPhase = 'calibration_contract_start';
                } else {
                    setError("Please enter a valid number between 1 and 100.");
                    return;
                }
                break;
            case 'calibration_contract_start':
                const contractDialogue = connectionMode === 'handy'
                    ? "Good. Now, find a speed that is intense and thrilling, right on the edge of what you can handle. This is our Contract. Enter the speed percentage and confirm."
                    : "Good. Now, increase the level to a point that is strong, intense, but not painful. This will be our Contract. Enter the level and confirm.";
                setCurrentStep({ dialogue: contractDialogue, command: null, mistressMood: 'demanding', action: null, sessionLengthInSteps: null, obedienceScoreChange: 0 });
                setSessionPhase('calibration_contract_wait');
                return;
            case 'calibration_contract_wait':
                 const contract = parseInt(calibrationInput, 10);
                if (!isNaN(contract) && contract > (contextForNextStep.threshold ?? 0) && contract <= 100) {
                    setCalibrationInput('');
                    nextPhase = 'session_running';
                    setSessionStartTime(Date.now());
                    setMaxIntensity({ a: 0, b: 0 });
                } else {
                    setError("Please enter a valid number for your contract, higher than your threshold.");
                    return;
                }
                break;
            case 'session_running':
                if (contextForNextStep.maxSteps && contextForNextStep.step >= contextForNextStep.maxSteps) {
                    nextPhase = 'session_end';
                } else {
                    nextPhase = 'session_running';
                }
                break;
            case 'session_evaluating_answer':
                 if (contextForNextStep.maxSteps && contextForNextStep.step >= contextForNextStep.maxSteps) {
                    nextPhase = 'session_end';
                } else {
                    nextPhase = 'session_running';
                }
                break;
            case 'session_paused_by_ai':
                nextPhase = 'session_running';
                break;
            default:
                nextPhase = sessionPhase;
                break;
        }
        
        let finalContext = { ...contextForNextStep };
        if (nextPhase === 'calibration_contract_start') finalContext.threshold = parseInt(calibrationInput, 10);
        if (nextPhase === 'session_running' && sessionPhase === 'calibration_contract_wait') finalContext.contract = parseInt(calibrationInput, 10);
        
        if (nextPhase === 'session_running' && !contextForNextStep.userAnswer) {
            finalContext.step += 1;
        }

        setSessionPhase(nextPhase);
        const result = await fetchNextStep(sessionPhase, finalContext);
        
        if (result) {
            setCurrentStep(result);
            if (result.mistressMood && finalContext.mistress) {
                const newImageUrl = mistressData[finalContext.mistress].images[result.mistressMood];
                if (newImageUrl) setMistressImageUrl(newImageUrl);
            }

            const newContextAfterAI = { ...finalContext };
            if (result.obedienceScoreChange) newContextAfterAI.obedienceScore = finalContext.obedienceScore + result.obedienceScoreChange;
            if (result.sessionLengthInSteps && !newContextAfterAI.maxSteps) newContextAfterAI.maxSteps = result.sessionLengthInSteps;
            newContextAfterAI.lastCommand = result.command || finalContext.lastCommand;
            newContextAfterAI.userAnswer = '';
            newContextAfterAI.userJustEdged = false;
            setSessionContext(newContextAfterAI);

            if (result.action === 'ask_question') {
                setSessionPhase('session_question_asked');
            } else if (result.action === 'pause') {
                setSessionPhase('session_paused_by_ai');
            }
        }

        if (nextPhase === 'session_end' && result) {
            ttsEngine.cancel();
            setTimeout(() => {
                if (sessionStartTime) {
                    const duration = Math.round((Date.now() - sessionStartTime) / 1000);
                    const record: SessionRecord = {
                        id: new Date().toISOString(),
                        date: new Date().toISOString(),
                        duration,
                        requestedDuration: finalContext.duration,
                        contract: finalContext.contract,
                        maxLevelA: maxIntensity.a,
                        maxLevelB: maxIntensity.b,
                        finalVerdict: result.dialogue,
                        finalObedienceScore: finalContext.obedienceScore,
                    };
                    saveSession(record);
                }

                setSessionPhase('idle');
                setConnectionMode('none');
                setSelectedMistress(null);
                setMistressImageUrl('');
                setCurrentStep(null);
                setSessionContext({ step: 0, lastCommand: null, threshold: null, contract: null, userJustEdged: false, mistress: null, duration: null, maxSteps: null, obedienceScore: 0, userAnswer: '' });
                setSessionStartTime(null);
                setLastUserAnswer(null);
            }, 8000);
        }

    }, [sessionPhase, fetchNextStep, sessionContext, calibrationInput, isPausedByUser, sessionStartTime, maxIntensity, connectionMode]);
    
    const handleListenForAnswer = useCallback(() => {
        if (!recognitionRef.current || isListening) return;
    
        const recognition = recognitionRef.current;
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    
        const stopAndProcess = () => {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            recognition.stop(); // This triggers 'onend' where the result is processed
        };
    
        recognition.onstart = () => {
            currentTranscriptRef.current = '';
            setInterimTranscript('');
            setIsListening(true);
            setError(null);
        };
    
        recognition.onresult = (event: any) => {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    
            let interim = '';
            let final = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    final += transcript + ' ';
                } else {
                    interim += transcript;
                }
            }
            
            // The full transcript is the combination of final parts and the current interim part.
            const liveTranscript = (currentTranscriptRef.current + final) + interim;
            setInterimTranscript(liveTranscript); // Update visualizer
    
            // Set a timer to stop if there's a pause.
            silenceTimerRef.current = window.setTimeout(stopAndProcess, 2500); // 2.5 second pause
        };
    
        recognition.onerror = (event: any) => {
            if (event.error !== 'no-speech') {
               setError(`Voice Error: ${event.error}. Pathetic.`);
            }
            stopAndProcess();
        };
    
        recognition.onend = () => {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            setIsListening(false);
            
            // To get the most complete answer, we combine the last-known state of the transcript
            // with any final results that may have just come in.
            const finalAnswer = (interimTranscript.trim() || "*remains silent*");
            
            if (sessionPhase === 'session_listening_for_answer') {
                setLastUserAnswer(finalAnswer);
                setInterimTranscript(''); // Clear the visualizer
                
                const newContext = { ...sessionContext, step: sessionContext.step + 1, userAnswer: finalAnswer };
                setSessionContext(newContext);
                
                setSessionPhase('session_evaluating_answer');
                handleAction(newContext);
            }
        };
        
        setSessionPhase('session_listening_for_answer');
        recognition.start();
    
    }, [isListening, handleAction, sessionPhase, sessionContext]);


    useEffect(() => {
        if (sessionPhase === 'session_question_asked' && !isListening) {
            handleListenForAnswer();
        }
    }, [sessionPhase, isListening, handleListenForAnswer]);


    useEffect(() => {
        if (sessionPhase === 'session_paused_by_ai') {
            const pauseDuration = Math.random() * 15000 + 5000;
            pauseTimeoutRef.current = window.setTimeout(() => {
                const newContext = { ...sessionContext };
                setSessionContext(newContext);
                setSessionPhase('session_running');
                handleAction(newContext);
            }, pauseDuration);
        }
        return () => {
            if (pauseTimeoutRef.current) {
                clearTimeout(pauseTimeoutRef.current);
            }
        };
    }, [sessionPhase, handleAction, sessionContext]);
    
    // Effect for the Edge countdown timer
    useEffect(() => {
        if (sessionPhase === 'session_edging' && edgePauseRemaining > 0) {
            edgeTimerRef.current = window.setInterval(() => {
                setEdgePauseRemaining(prev => Math.max(0, prev - 1000));
            }, 1000);
        }
        return () => {
            if (edgeTimerRef.current) {
                clearInterval(edgeTimerRef.current);
            }
        }
    }, [sessionPhase, edgePauseRemaining]);

    const handleSelectMistress = (key: MistressKey) => {
        setSelectedMistress(key);
        setSessionContext(prev => ({ ...prev, mistress: key, obedienceScore: 0 }));
        const initialImage = mistressData[key].images['welcoming'] || mistressData[key].portrait;
        setMistressImageUrl(initialImage);
    };

    const handleSelectEstim = () => {
        setConnectionMode('estim');
        setSessionPhase('setup');
    };

    const handleSelectHandy = () => {
        setConnectionMode('handy');
    };
    
    const handleConfirmDuration = () => {
        setError(null);
        let contextUpdate: Partial<SessionContext>;

        if (durationSelection === 'user') {
            const minutes = parseInt(durationInput, 10);
            if (isNaN(minutes) || minutes < 5 || minutes > 60) {
                setError("Please enter a valid duration between 5 and 60 minutes.");
                return;
            }
            // Approx 2.5 steps per minute
            const maxSteps = Math.ceil(minutes * 2.5);
            contextUpdate = { duration: minutes, maxSteps };
        } else {
            contextUpdate = { duration: 'mistress_choice', maxSteps: null };
        }
        
        const newContext = { ...sessionContext, ...contextUpdate };
        setSessionContext(newContext);
        setSessionPhase('setup_calibration_choice');
    };

    const handleConnectHandy = async () => {
        if (!handyKey) {
            setHandyConnectionError('Connection key cannot be empty.');
            return;
        }
        setIsConnectingHandy(true);
        setHandyConnectionError(null);
        try {
            await handy.verifyConnection(handyKey);
            setSessionPhase('setup');
        } catch (error) {
            setHandyConnectionError(error instanceof Error ? error.message : 'An unknown connection error occurred.');
        } finally {
            setIsConnectingHandy(false);
        }
    };

    const handleToggleMute = () => {
        setIsMuted(prevMuted => {
            const newMutedState = !prevMuted;
            audioEngine.setMuted(newMutedState);
            return newMutedState;
        });
    };

    const handleToggleVoiceMute = () => {
        setIsVoiceMuted(prev => {
            const newState = !prev;
            ttsEngine.setMuted(newState);
            localStorage.setItem('synara_voice_muted', String(newState));
            return newState;
        });
    };

    const handleVoiceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const uri = e.target.value;
        setSelectedVoiceURI(uri);
        ttsEngine.setVoice(uri);
        localStorage.setItem('synara_voice_uri', uri);
    };

    const handleToneChange = (tone: VoiceTone) => {
        setVoiceTone(tone);
        ttsEngine.setTone(tone);
        localStorage.setItem('synara_voice_tone', tone);
    };

    const handlePauseResume = () => {
        setIsPausedByUser(prev => {
            const newPausedState = !prev;
            if (newPausedState) {
                setSessionPhase('session_paused_by_user');
                ttsEngine.cancel();
            } else {
                 const newContext = { ...sessionContext };
                 setSessionContext(newContext);
                 setSessionPhase('session_running');
                 handleAction(newContext);
            }
            return newPausedState;
        });
    };

    const handleEdge = () => {
        if (sessionPhase !== 'session_running') return;
        
        ttsEngine.cancel();
        setSessionPhase('session_edging');

        if (connectionMode === 'estim') {
            audioEngineRef.current?.playEdgeSignal();
            setTimeout(() => {
                audioEngineRef.current?.silence();
            }, 1500);
        } else if (connectionMode === 'handy') {
            handy.playEdgeSignal();
        }

        const pauseDuration = Math.floor(Math.random() * 25000) + 5000;
        setEdgePauseRemaining(pauseDuration);

        pauseTimeoutRef.current = window.setTimeout(() => {
            const newContext = { ...sessionContext, userJustEdged: true };
            setSessionContext(newContext);
            setSessionPhase('session_running');
            handleAction(newContext);
        }, pauseDuration);
    };

    const handleShowHistory = () => {
        setSessionHistory(getSessionHistory());
        setView('history');
    };

    const handleClearHistory = () => {
        if (window.confirm("Are you sure you want to permanently delete all session records?")) {
            clearHistory();
            setSessionHistory([]);
        }
    };
    
    const handleListenForCalibration = () => {
        if (!recognitionRef.current || isListening) return;
        
        recognitionRef.current.onstart = () => setIsListening(true);
        recognitionRef.current.onend = () => setIsListening(false);

        recognitionRef.current.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript;
            const numericResult = transcript.match(/\d+/);
            if (numericResult && numericResult[0]) {
                setCalibrationInput(numericResult[0]);
            } else {
                setError(`I heard "${transcript}", but I require a number.`);
            }
        };
    
        recognitionRef.current.onerror = (event: any) => {
            if (event.error === 'no-speech') setError("I didn't hear anything.");
            else setError(`Voice Error: ${event.error}`);
        };
        
        recognitionRef.current.start();
    };
    
    const renderActionButton = () => {
        if (isPausedByUser) {
            return (
                <button
                    onClick={handlePauseResume}
                    className="w-full bg-gradient-to-r from-cyan-500 to-green-500 text-white font-bold py-3 px-8 rounded-full shadow-lg hover:scale-105 transform transition-transform duration-300"
                >
                    Resume Session
                </button>
            );
        }
        
        const buttonLabels: Partial<Record<SessionPhase, string>> = {
            setup: 'I Accept and Submit',
            calibration_threshold_start: 'Ready to Calibrate',
            calibration_threshold_wait: 'Confirm Threshold',
            calibration_contract_start: 'Ready for Contract',
            calibration_contract_wait: 'Confirm Contract',
            session_running: (sessionContext.maxSteps && sessionContext.step >= sessionContext.maxSteps) ? 'Endure the Finale' : 'I am ready for more...',
            session_end: 'Session Complete'
        };

        const currentLabel = buttonLabels[sessionPhase] ?? '...';
        const isDisabled = isLoading || sessionPhase === 'session_end' || sessionPhase === 'session_paused_by_ai' || sessionPhase === 'session_paused_by_user' || sessionPhase === 'session_edging' || sessionPhase === 'session_listening_for_answer' || sessionPhase === 'session_evaluating_answer' || sessionPhase === 'session_question_asked';

        return (
             <button
                onClick={() => handleAction()}
                disabled={isDisabled}
                className="w-full bg-gradient-to-r from-pink-500 to-cyan-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-pink-500/20 hover:scale-105 transform transition-transform duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
                {isLoading ? 'She is deciding...' : currentLabel}
            </button>
        );
    };

    const renderIdleContent = () => {
        if (view === 'history') {
            return (
                <div className="w-full max-w-3xl mx-auto flex flex-col items-center gap-6 animate-fade-in">
                    <h1 className="text-3xl font-bold text-pink-500 tracking-wider">Session Archives</h1>
                    <div className="w-full space-y-4 max-h-[70vh] overflow-y-auto p-1">
                        {sessionHistory.length === 0 ? (
                            <p className="text-gray-400 text-center py-8">No sessions recorded yet.</p>
                        ) : (
                            sessionHistory.map(record => (
                                <div key={record.id} className="bg-gray-800/50 p-4 rounded-lg border border-gray-700">
                                    <p className="text-sm text-gray-400">{new Date(record.date).toLocaleString()}</p>
                                    <p className="mt-2 italic text-gray-300">"{record.finalVerdict}"</p>
                                    <div className="mt-3 pt-3 border-t border-gray-700 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-sm">
                                        <div><span className="text-xs text-gray-500 block">Duration</span> {Math.floor(record.duration / 60)}m {record.duration % 60}s</div>
                                        <div><span className="text-xs text-gray-500 block">Plan</span> {typeof record.requestedDuration === 'number' ? `${record.requestedDuration} min` : 'Mistress Choice'}</div>
                                        <div><span className="text-xs text-gray-500 block">Contract</span> {record.contract}%</div>
                                        <div><span className="text-xs text-gray-500 block">Max A</span> <span className="text-pink-400">{record.maxLevelA}%</span></div>
                                        <div><span className="text-xs text-gray-500 block">Max B</span> <span className="text-cyan-400">{record.maxLevelB}%</span></div>
                                        <div><span className="text-xs text-gray-500 block">Score</span> <span className="font-bold">{record.finalObedienceScore}</span></div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                    <div className="flex gap-4 mt-4">
                        <button onClick={() => setView('main')} className="bg-gray-700 text-white font-bold py-2 px-6 rounded-full hover:bg-gray-600 transition-colors">
                            Back
                        </button>
                         {sessionHistory.length > 0 && (
                            <button onClick={handleClearHistory} className="text-red-400 hover:text-white hover:bg-red-500/20 font-bold py-2 px-6 rounded-full transition-colors">
                                Clear Archives
                            </button>
                        )}
                    </div>
                </div>
            );
        }

        if (selectedMistress) {
            if (connectionMode === 'handy' && sessionPhase === 'idle') {
                 return (
                    <div className="text-center flex flex-col items-center animate-fade-in w-full max-w-md">
                        <h1 className="text-3xl font-bold text-cyan-500 tracking-wider">Connect to The Handy</h1>
                        <p className="mt-4 text-gray-400 text-sm">
                            Your Connection Key is a long string of letters and numbers provided by The Handy. Ensure you copy the entire key. 
                            <a href="https://www.handyfeeling.com/api/handy-rest/v3/docs/#obtaining-a-connection-key" target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline ml-1">
                                Learn how to get your key.
                            </a>
                        </p>
                        <div className="mt-6 w-full space-y-2">
                            <input 
                                type="text"
                                value={handyKey}
                                onChange={(e) => {
                                    setHandyKey(e.target.value);
                                    setHandyConnectionError(null);
                                }}
                                placeholder="Enter Your Full Connection Key"
                                className="bg-gray-800 border border-gray-700 text-white text-center text-lg rounded-lg focus:ring-cyan-500 focus:border-cyan-500 block w-full p-2.5 font-mono"
                            />
                             {handyKey.length > 0 && handyKey.length < 16 && (
                                <p className="text-amber-400 text-xs text-left">Warning: This key appears too short. Please ensure you have copied the full key.</p>
                            )}
                            {handyConnectionError && <p className="text-red-400 text-sm mt-2">{handyConnectionError}</p>}
                             <div className="pt-4 space-y-4">
                                <button
                                    onClick={handleConnectHandy}
                                    disabled={isConnectingHandy}
                                    className="w-full bg-gradient-to-r from-cyan-500 to-pink-500 text-white font-bold py-3 px-8 rounded-full shadow-lg hover:scale-105 transform transition-transform duration-300 disabled:opacity-50"
                                >
                                    {isConnectingHandy ? 'Connecting...' : 'Connect'}
                                </button>
                                <button
                                    onClick={() => {
                                        setConnectionMode('none');
                                    }}
                                    className="w-full bg-gray-700 text-white font-bold py-2 px-6 rounded-full hover:bg-gray-600 transition-colors"
                                >
                                    Back
                                </button>
                            </div>
                        </div>
                    </div>
                );
            }

            return (
                 <div className="text-center flex flex-col items-center animate-fade-in">
                    <h1 className="text-4xl font-bold text-pink-500 tracking-wider">{mistressData[selectedMistress].name}</h1>
                    <p className="mt-4 max-w-md text-gray-400">
                        How will you connect to me tonight?
                    </p>
                    <div className="mt-8 w-full max-w-sm space-y-4">
                        <button
                            onClick={handleSelectEstim}
                            className="w-full bg-gradient-to-r from-pink-500 to-cyan-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-pink-500/20 hover:scale-105 transform transition-transform duration-300"
                        >
                            Connect via Audio E-Stim
                        </button>
                        <button
                            onClick={handleSelectHandy}
                            className="w-full bg-gradient-to-r from-cyan-500 to-pink-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-cyan-500/20 hover:scale-105 transform transition-transform duration-300"
                        >
                           Connect via The Handy
                        </button>
                    </div>

                    {availableVoices.length > 0 && (
                        <div className="mt-8 w-full max-w-sm text-left">
                            <label htmlFor="voice-select" className="block text-sm font-medium text-gray-400 mb-2 text-center">
                                Voice Preference
                            </label>
                            <select
                                id="voice-select"
                                value={selectedVoiceURI}
                                onChange={handleVoiceChange}
                                className="bg-gray-800 border border-gray-700 text-white text-sm rounded-lg focus:ring-pink-500 focus:border-pink-500 block w-full p-2.5"
                            >
                                {availableVoices.map(voice => (
                                    <option key={voice.voiceURI} value={voice.voiceURI}>
                                        {voice.name} ({voice.lang})
                                    </option>
                                ))}
                            </select>
                            <div className="mt-4 w-full text-left">
                                <label className="block text-sm font-medium text-gray-400 mb-2 text-center">
                                    Voice Tone
                                </label>
                                <div className="flex gap-2">
                                    {(['normal', 'softer', 'harsher', 'robotic'] as VoiceTone[]).map(tone => (
                                        <button 
                                            key={tone}
                                            onClick={() => handleToneChange(tone)}
                                            className={`w-full p-2 rounded transition-colors text-sm capitalize ${voiceTone === tone ? 'bg-pink-500 text-white' : 'bg-gray-700 hover:bg-gray-600'}`}
                                        >
                                            {tone}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                     <div className="flex gap-4 mt-8">
                        <button onClick={() => setSelectedMistress(null)} className="bg-gray-700 text-white font-bold py-2 px-6 rounded-full hover:bg-gray-600 transition-colors">
                            Change Mistress
                        </button>
                        <button onClick={handleShowHistory} className="bg-gray-700 text-white font-bold py-2 px-6 rounded-full hover:bg-gray-600 transition-colors">
                            Session Archives
                        </button>
                     </div>
                </div>
            )
        }

        // Mistress Selection Screen
        return (
            <div className="text-center flex flex-col items-center animate-fade-in w-full max-w-4xl">
                <h1 className="text-4xl font-bold text-pink-500 tracking-wider">Choose your Mistress</h1>
                <p className="mt-4 max-w-md text-gray-400">
                    Your choice will guide the entire session.
                </p>
                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {(Object.keys(mistressData) as MistressKey[]).map(key => (
                        <div key={key} onClick={() => handleSelectMistress(key)} className="group cursor-pointer">
                             <div className="w-64 h-80 rounded-lg overflow-hidden shadow-lg border-2 border-transparent group-hover:border-pink-500 group-hover:scale-105 transition-all duration-300">
                                <img
                                    src={mistressData[key].portrait}
                                    alt={`Portrait of ${mistressData[key].name}`}
                                    className="w-full h-full object-cover object-center"
                                />
                            </div>
                            <h2 className="mt-4 text-2xl font-bold text-gray-300 group-hover:text-pink-500 transition-colors">{mistressData[key].name}</h2>
                        </div>
                    ))}
                </div>
            </div>
        );
    }
    
    const renderDurationSelection = () => {
        return (
            <div className="w-full max-w-md mx-auto flex flex-col items-center gap-6 animate-fade-in text-center">
                <h1 className="text-3xl font-bold text-pink-500 tracking-wider">Session Duration</h1>
                <p className="text-gray-400">How long will you serve me?</p>
                
                <div className="w-full bg-gray-800/50 p-4 rounded-lg border border-gray-700 space-y-4">
                    <div className="flex gap-2">
                        <button onClick={() => setDurationSelection('user')} className={`w-full p-2 rounded transition-colors ${durationSelection === 'user' ? 'bg-pink-500 text-white' : 'bg-gray-700 hover:bg-gray-600'}`}>I will decide</button>
                        <button onClick={() => setDurationSelection('mistress')} className={`w-full p-2 rounded transition-colors ${durationSelection === 'mistress' ? 'bg-pink-500 text-white' : 'bg-gray-700 hover:bg-gray-600'}`}>Mistress will decide</button>
                    </div>

                    {durationSelection === 'user' && (
                        <div>
                            <label className="block text-sm text-gray-400 mb-2">Duration (5-60 minutes)</label>
                            <input
                                type="number"
                                value={durationInput}
                                onChange={e => setDurationInput(e.target.value)}
                                min="5"
                                max="60"
                                className="bg-gray-800 border border-gray-700 text-white text-center text-2xl rounded-lg focus:ring-pink-500 focus:border-pink-500 block w-full p-2.5 font-mono"
                            />
                        </div>
                    )}
                    {durationSelection === 'mistress' && (
                        <p className="text-gray-400 italic p-4">You have placed your time in my hands. A wise choice... or a foolish one. We shall see.</p>
                    )}
                </div>

                <button onClick={handleConfirmDuration} className="w-full bg-gradient-to-r from-pink-500 to-cyan-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-pink-500/20 hover:scale-105 transform transition-transform duration-300">
                    Confirm Duration
                </button>
                 {error && <div className="p-2 text-sm text-red-400 bg-red-900/20 rounded-lg border border-red-500/30 w-full" onClick={() => setError(null)}>{error}</div>}
            </div>
        );
    };

    const handleAcceptDefaults = () => {
        const newContext = { ...sessionContext, threshold: 20, contract: 60, step: 0 };
        setSessionContext(newContext);
        setSessionPhase('session_running');
        // We need to call handleAction to fetch the *first* step from the AI
        handleAction(newContext);
    };

    const handleStartManualCalibration = () => {
        const newContext = { ...sessionContext, step: 0 };
        setSessionContext(newContext);
        setSessionPhase('calibration_threshold_start');
        handleAction(newContext);
    };

    const renderCalibrationChoice = () => {
        return (
            <div className="w-full max-w-md mx-auto flex flex-col items-center gap-6 animate-fade-in text-center">
                <h1 className="text-3xl font-bold text-pink-500 tracking-wider">Calibration</h1>
                <p className="text-gray-400">Accept the default settings or calibrate manually for a more personalized session.</p>
                
                <div className="w-full bg-gray-800/50 p-6 rounded-lg border border-gray-700 space-y-2">
                    <h3 className="text-lg font-bold text-cyan-400">Default Settings</h3>
                    <p><span className="font-bold">Threshold:</span> 20% (A gentle starting point)</p>
                    <p><span className="font-bold">Contract:</span> 60% (An intense limit)</p>
                </div>
    
                <div className="w-full space-y-4">
                    <button onClick={handleAcceptDefaults} className="w-full bg-gradient-to-r from-cyan-500 to-green-500 text-white font-bold py-3 px-8 rounded-full shadow-lg hover:scale-105 transform transition-transform duration-300">
                        Accept Defaults & Begin
                    </button>
                    <button onClick={handleStartManualCalibration} className="w-full bg-gray-700 text-white font-bold py-2 px-6 rounded-full hover:bg-gray-600 transition-colors">
                        Calibrate Manually
                    </button>
                </div>
            </div>
        );
    };

    const renderContent = () => {
        if (sessionPhase === 'idle') {
            return renderIdleContent();
        }

        if (sessionPhase === 'setup_duration') {
            return renderDurationSelection();
        }

        if (sessionPhase === 'setup_calibration_choice') {
            return renderCalibrationChoice();
        }
        
        const isSessionActive = sessionPhase.startsWith('session_');

        return (
            <div className="w-full max-w-2xl mx-auto flex flex-col items-center gap-6 animate-fade-in">
                {(isLoading && sessionPhase !== 'session_paused_by_ai') && (
                    <div className="absolute inset-0 bg-gray-900/80 backdrop-blur-sm flex flex-col items-center justify-center z-10">
                        <Loader />
                        <p className="mt-4 text-gray-400 tracking-widest animate-pulse">She is thinking...</p>
                    </div>
                )}
                
                {error && <div className="p-4 text-red-400 bg-red-900/20 rounded-lg border border-red-500/30 w-full" onClick={() => setError(null)}>{error}</div>}

                {mistressImageUrl && (
                     <div className="mb-2 w-full max-w-md h-96 rounded-lg overflow-hidden shadow-lg shadow-pink-500/10 border border-gray-700 relative">
                        <img
                            key={mistressImageUrl}
                            src={mistressImageUrl}
                            alt={`Image of ${sessionContext.mistress ? mistressData[sessionContext.mistress].name : 'your Mistress'}`}
                            className="w-full h-full object-cover object-center animate-fade-in"
                        />
                        {isSessionActive && (
                            <div className="absolute top-2 right-2 bg-gray-900/50 backdrop-blur-sm rounded-full p-2 text-center">
                                <span className="text-xs text-cyan-400 uppercase tracking-wider block">Obedience</span>
                                <span className="text-2xl font-bold text-white">{sessionContext.obedienceScore}</span>
                            </div>
                        )}
                    </div>
                )}

                {lastUserAnswer && sessionPhase === 'session_evaluating_answer' && (
                     <div className="text-left p-4 bg-gray-700/30 rounded-xl border border-gray-600 w-full self-end max-w-md ml-auto animate-fade-in">
                        <p className="text-sm font-bold text-gray-400">You said:</p>
                        <p className="text-lg italic text-gray-300">"{lastUserAnswer}"</p>
                    </div>
                )}


                {currentStep && (
                    <div className="text-center p-6 bg-gray-800/50 rounded-xl border border-gray-700 w-full animate-fade-in">
                        <p className="text-lg italic text-gray-300 leading-relaxed">"{currentStep.dialogue}"</p>
                    </div>
                )}

                {sessionPhase === 'setup' && (
                    <div className="p-4 text-amber-400 bg-amber-900/20 rounded-lg border border-amber-500/30 w-full max-w-md">
                        <p className="font-bold">A New Game:</p>
                        <p className="text-sm">This session is interactive. I will ask you questions. You must answer with your voice. Your obedience will be scored. Only the most obedient pets earn their release.</p>
                    </div>
                )}
                
                {sessionPhase === 'session_paused_by_ai' && (
                    <div className="text-center p-4 bg-gray-800/50 rounded-xl border-dashed border-cyan-500/50 w-full">
                        <p className="text-lg italic text-cyan-400 animate-pulse">She is waiting... watching you squirm...</p>
                    </div>
                )}
                
                 {sessionPhase === 'session_edging' && (
                    <div className="text-center p-4 bg-gray-800/50 rounded-xl border-dashed border-amber-500/50 w-full">
                        <p className="text-lg italic text-amber-400 animate-pulse">You are on the edge... She feels your weakness. Hold on.</p>
                        <p className="text-md text-gray-400 mt-2">Resuming in {Math.round(edgePauseRemaining / 1000)} seconds...</p>
                    </div>
                )}

                {sessionPhase === 'session_paused_by_user' && (
                    <div className="text-center p-4 bg-gray-800/50 rounded-xl border-dashed border-amber-500/50 w-full">
                        <p className="text-lg italic text-amber-400">Session Paused. Catch your breath.</p>
                    </div>
                )}

                {sessionPhase === 'session_listening_for_answer' && (
                     <div className="text-left p-4 bg-gray-700/20 rounded-xl border border-dashed border-pink-500/50 w-full self-end max-w-md ml-auto animate-fade-in">
                        <p className="text-sm font-bold text-pink-400 animate-pulse">Listening...</p>
                        <p className="text-lg italic text-gray-300 min-h-[28px]">
                            {interimTranscript ? `"${interimTranscript}"` : ''}
                        </p>
                    </div>
                )}
                
                {(sessionPhase === 'calibration_threshold_wait' || sessionPhase === 'calibration_contract_wait') && (
                    <div className="flex flex-col items-center gap-4 w-full">
                        {connectionMode !== 'none' && <CalibrationVisualizer mode={connectionMode} value={calibrationInput} />}
                        <div className="relative w-48">
                             <input 
                                type="number"
                                value={calibrationInput}
                                onChange={(e) => setCalibrationInput(e.target.value)}
                                placeholder="Enter Level %"
                                className="bg-gray-800 border border-gray-700 text-white text-center text-2xl rounded-lg focus:ring-pink-500 focus:border-pink-500 block w-full p-2.5 font-mono"
                            />
                            {isSpeechRecognitionSupported && (
                                <button 
                                    onClick={handleListenForCalibration}
                                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full transition-colors ${isListening ? 'text-red-500 bg-red-500/20 animate-pulse' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
                                    aria-label="Use voice input for calibration"
                                >
                                    <MicrophoneIcon className="w-6 h-6" />
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {currentStep?.command && (
                     <div className="bg-gray-800 rounded-xl border border-gray-700 shadow-lg w-full">
                        <h2 className="text-sm font-bold uppercase tracking-widest text-cyan-500 p-3 border-b border-gray-700">Device Command</h2>
                        {connectionMode === 'estim' && currentStep.command.levelA !== undefined && (
                            <>
                                <div className="grid grid-cols-2 gap-4 p-4 text-center">
                                    <div>
                                        <label className="text-xs text-gray-400 uppercase tracking-wider">Level A</label>
                                        <p className="text-3xl font-mono text-pink-400">{currentStep.command.levelA}%</p>
                                    </div>
                                    <div>
                                        <label className="text-xs text-gray-400 uppercase tracking-wider">Level B</label>
                                        <p className="text-3xl font-mono text-cyan-400">{currentStep.command.levelB}%</p>
                                    </div>
                                </div>
                                <div className="border-t border-gray-700 p-4 text-center">
                                    <label className="text-xs text-gray-400 uppercase tracking-wider">Mode</label>
                                    <p className="text-3xl font-mono text-cyan-400">{currentStep.command.mode}</p>
                                </div>
                            </>
                        )}
                        {connectionMode === 'handy' && currentStep.command.handyPattern && (
                             <>
                                <div className="p-4 text-center">
                                    <label className="text-xs text-gray-400 uppercase tracking-wider">Pattern</label>
                                    <p className="text-3xl font-mono text-cyan-400 capitalize">{currentStep.command.handyPattern.replace('_', ' ')}</p>
                                </div>
                                {currentStep.command.handyPattern === 'simple' && currentStep.command.speed !== undefined && (
                                    <div className="grid grid-cols-2 gap-4 p-4 border-t border-gray-700 text-center">
                                        <div>
                                            <label className="text-xs text-gray-400 uppercase tracking-wider">Speed</label>
                                            <p className="text-3xl font-mono text-pink-400">{currentStep.command.speed}%</p>
                                        </div>
                                        <div>
                                            <label className="text-xs text-gray-400 uppercase tracking-wider">Stroke</label>
                                            <p className="text-3xl font-mono text-cyan-400">{currentStep.command.stroke}%</p>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
                
                <div className="flex items-center justify-center gap-4 w-full max-w-md">
                    <div className="text-center w-full">
                        {renderActionButton()}
                    </div>
                    {(sessionPhase === 'session_running' || sessionPhase === 'session_evaluating_answer') && (
                         <button
                            onClick={handleEdge}
                            className="w-full bg-gradient-to-r from-amber-500 to-red-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-amber-500/20 hover:scale-105 transform transition-transform duration-300"
                        >
                           Edge
                        </button>
                    )}
                </div>

                {isSessionActive && (
                    <div className="mt-4">
                        <button
                            onClick={handlePauseResume}
                            disabled={sessionPhase === 'session_question_asked' || sessionPhase === 'session_listening_for_answer' || sessionPhase === 'session_evaluating_answer' || sessionPhase === 'session_edging'}
                            className="flex items-center gap-2 text-gray-400 border border-gray-600 hover:text-white hover:border-amber-500 transition-colors py-2 px-4 rounded-full text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <PauseIcon className="w-4 h-4" />
                            Emergency Pause
                        </button>
                    </div>
                )}
            </div>
        );
    };

    return (
        <main className="min-h-screen text-gray-200 flex flex-col items-center justify-center p-4 font-sans relative">
             <div className="absolute top-4 right-4 flex items-start gap-4">
                <div className="text-center">
                    <button
                        onClick={handleToggleVoiceMute}
                        className="p-2 text-gray-400 hover:text-white transition-colors"
                        aria-label={isVoiceMuted ? "Unmute Synara's Voice" : "Mute Synara's Voice"}
                    >
                        {isVoiceMuted ? <SpeakerXMarkIcon className="w-6 h-6" /> : <SpeakerWaveIcon className="w-6 h-6" />}
                    </button>
                    <p className="text-xs text-gray-500 -mt-1">Voice</p>
                </div>
                {connectionMode === 'estim' && (
                     <div className="text-center">
                        <button 
                            onClick={handleToggleMute}
                            className="p-2 text-gray-400 hover:text-white transition-colors"
                            aria-label={isMuted ? "Unmute E-Stim Audio" : "Mute E-Stim Audio"}
                        >
                            {isMuted ? <SpeakerXMarkIcon className="w-6 h-6" /> : <SpeakerWaveIcon className="w-6 h-6" />}
                        </button>
                        <p className="text-xs text-gray-500 -mt-1">E-Stim</p>
                    </div>
                )}
            </div>
            {renderContent()}
        </main>
    );
};

export default App;
