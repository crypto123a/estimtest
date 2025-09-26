
export type HandyPattern = 'simple' | 'hard_thrust' | 'tease' | 'pulse' | 'slow_grind' | 'edge';

export interface DeviceCommand {
  // E-stim
  levelA?: number;
  levelB?: number;
  mode?: string;
  // Handy
  handyPattern?: HandyPattern;
  speed?: number;
  stroke?: number;
}

export interface SessionStep {
  dialogue: string;
  command: DeviceCommand | null;
  mistressMood: string | null;
  action: 'pause' | 'ask_question' | null;
  sessionLengthInSteps?: number | null;
  obedienceScoreChange?: number | null;
}

export type SessionPhase = 
  | 'idle' 
  | 'setup'
  | 'setup_duration'
  | 'setup_calibration_choice'
  | 'calibration_threshold_start'
  | 'calibration_threshold_wait'
  | 'calibration_contract_start'
  | 'calibration_contract_wait'
  | 'session_running'
  | 'session_question_asked'
  | 'session_listening_for_answer'
  | 'session_evaluating_answer'
  | 'session_paused_by_ai'
  | 'session_paused_by_user'
  | 'session_edging'
  | 'session_end';

export type MistressKey = 'synara' | 'carmella' | 'cherry' | 'aurora';

export interface SessionContext {
    step: number;
    lastCommand: DeviceCommand | null;
    threshold: number | null;
    contract: number | null;
    userJustEdged?: boolean;
    mistress: MistressKey | null;
    duration?: number | 'mistress_choice' | null;
    maxSteps?: number | null;
    obedienceScore: number;
    userAnswer?: string;
}

export interface SessionRecord {
  id: string;
  date: string;
  duration: number; // in seconds
  requestedDuration: number | 'mistress_choice' | null;
  contract: number | null;
  maxLevelA: number;
  maxLevelB: number;
  finalVerdict: string;
  finalObedienceScore: number;
}

export type VoiceTone = 'normal' | 'softer' | 'harsher' | 'robotic';