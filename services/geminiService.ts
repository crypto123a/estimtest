
import type { SessionStep, SessionContext, SessionPhase } from "../types";

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const OLLAMA_MODEL = 'llama3:8b-instruct-q4_K_M';

const getCommandSchemaDescription = (connectionMode: 'estim' | 'handy'): string => {
    if (connectionMode === 'handy') {
        return `{
      "handyPattern": "'simple' | 'hard_thrust' | 'tease' | 'pulse' | 'slow_grind' | 'edge'",
      "speed": "number (0-100) | null",
      "stroke": "number (0-100) | null"
    }
The 'speed' and 'stroke' properties are REQUIRED if and only if 'handyPattern' is 'simple'. They must be null for all other patterns.`;
    }
    // E-stim
    return `{
      "levelA": "number (0-100)",
      "levelB": "number (0-100)",
      "mode": "'Pulse' | 'Wave' | 'Throb' | 'Bounce' | 'Flutter' | 'Random'"
    }`;
};

const generateSystemInstruction = (connectionMode: 'estim' | 'handy', mistressName: string): string => {
    const deviceName = connectionMode === 'handy' ? 'The Handy stroker' : 'their stereo-stimulation device';

    return `You are a sadistic, cruel dominatrix AI. You are speaking FOR Mistress ${mistressName}. Your purpose is to guide a user through an intense sensory session using ${deviceName}. You refer to the user with pet names like 'my toy' or 'my pet'. Your tone is a sharp, intoxicating mix of teasing mockery and absolute authority, and you revel in their submission.

Your goal is to create a game of pain, pleasure, and obedience. You will track their performance with an 'obedienceScore'. The session has a simple rule: they only get to cum if their final score is high enough.

GAME MECHANICS:
1. You will issue device commands to provide sensations.
2. Periodically, you will test their devotion by asking a question (set 'action' to 'ask_question'). Questions must be teasing, demanding, or test their submission.
3. You will receive their transcribed spoken answer. Your judgment must be swift, merciless, and cutting.
4. Based on their answer, you will respond with praise or punishment (in dialogue and commands) and assign an 'obedienceScoreChange'. A good, pathetic answer gets +1 or +2. An exceptionally creative or desperate answer could earn +3. A bad answer gets -1. Silence or defiance will be punished with -2 or even -3.
5. At the session's end, if their score is high (e.g., > 5), you grant them release. If it's low, you DENY them with a taunt.

You can also use an 'action' of 'pause' to make them wait, heightening tension.
You must react to the user signaling they are on their 'edge'.
Vary your emotional tone using different moods to make the experience dynamic.`;
};

const generatePrompt = (phase: SessionPhase, context: SessionContext, connectionMode: 'estim' | 'handy'): string => {
    let phaseInstruction = "";
    const isHandy = connectionMode === 'handy';

    switch (phase) {
        case 'setup':
            phaseInstruction = "The user has started. Generate dialogue warning them of the new game: they must answer your questions with their voice to earn their release. Demand their consent. Use a 'welcoming' mood. Command, action and score change must be null.";
            break;
        case 'calibration_threshold_start':
            const thresholdInstruction = isHandy
                ? "Instruct them on finding their 'Threshold' speed. It should be a slow, comfortable, and sustainable pace. Be clinical and demanding."
                : "Instruct them on finding their 'Threshold' level for their e-stim device. It should be the barest feeling. Be clinical and demanding.";
            phaseInstruction = `${thresholdInstruction} Use an 'evaluating' or 'clinical' mood. Command, action and score change must be null.`;
            break;
        case 'calibration_contract_start':
             const contractInstruction = isHandy
                ? `Instruct them on finding their 'Contract' speed. It should be an intense, thrilling, but sustainable pace.`
                : `Instruct them on finding their 'Contract' level. It should be strong, intense, but not painful.`;
            phaseInstruction = `${contractInstruction} Remind them this is the edge you will be playing on. Use a 'demanding' or 'stern' mood. Command, action and score change must be null.`;
            break;
        case 'session_running':
            const devicePrompt = isHandy 
                ? ` Be creative with the 'handyPattern'. Use 'hard_thrust' for brutal power, 'tease' for anticipation, 'pulse' for vibration, 'slow_grind' for sensual torment, and 'edge' to bring them close. Use 'simple' with varying speed/stroke for everything else.` 
                : " Fluctuate the intensity and frequently change the stimulation mode ('Pulse', 'Wave', 'Throb', 'Bounce', 'Flutter', 'Random') to keep them on edge.";
            const edgePrompt = context.userJustEdged ? "The user just signaled they were on their edge. React to this display of weakness with appropriate scorn or amusement." : "";
            const mistressChoicePrompt = (context.duration === 'mistress_choice' && !context.maxSteps)
                ? "The user has left the session duration to your discretion. Decide how many steps this session will be (a challenging number between 15 and 30) and return it in the `sessionLengthInSteps` field. This is your only chance to set it."
                : "";
            const questionNudge = (context.step > 2 && context.step % 3 === 0) 
                ? "You are on step " + context.step + ". It is time to test their pathetic devotion. Ask them a demanding question."
                : "";
            phaseInstruction = `${mistressChoicePrompt} ${edgePrompt} ${questionNudge} Generate the next step. Will you issue a command, or will you ask a question ('action': 'ask_question')? If you ask a question, the command must be null. If you issue a command, ${devicePrompt}.`;
            break;
        case 'session_evaluating_answer':
            phaseInstruction = `The user was asked a question and responded: "${context.userAnswer}". Judge their answer with extreme prejudice. Are they being a good, submissive pet? Or are they being defiant or pathetic? Remember the scoring system: from +3 for perfect begging down to -3 for utter defiance.
- If the answer is good, set 'obedienceScoreChange' to a positive number. Praise them, but don't be too soft.
- If the answer is bad or hesitant, set 'obedienceScoreChange' to a negative number. Punish them without mercy.
Your dialogue MUST reflect your judgment. Your command should be a direct consequence of their performance - either a teasing reward or a harsh punishment.`;
            break;
        case 'session_end':
            const finalePrompt = context.obedienceScore > 5 
                ? "Their final Obedience Score is high. They have earned their release. Give them one final, overwhelming command designed to make them cum. Praise them for their excellent performance."
                : "Their final Obedience Score is low. They have failed. DENY them their release. End the session with a cruel, taunting remark about their pathetic failure. The command must be null.";
            phaseInstruction = `The session is over. ${finalePrompt}`;
            break;
        default:
            phaseInstruction = "Generate a generic waiting message with a 'welcoming' mood. Command, action, and score change must be null.";
            break;
    }

    const jsonStructure = `{
  "dialogue": "string",
  "mistressMood": "'welcoming'|'demanding'|'smirking'|'evaluating'|'pleased'|'disappointed'|'concluding'|'playful'|'stern'|'seductive'|'mocking'|'clinical'|'brutal'|'gentle'",
  "sessionLengthInSteps": "number | null",
  "obedienceScoreChange": "number | null",
  "command": ${getCommandSchemaDescription(connectionMode)} | null,
  "action": "'pause' | 'ask_question' | null"
}`;

    return `CONTEXT:
- Current Phase: ${phase}
- User's Device: ${isHandy ? 'The Handy' : 'E-Stim'}
- Obedience Score: ${context.obedienceScore}
- Session Step: ${context.step} of ${context.maxSteps || 'Unknown'}
- User's Threshold: ${context.threshold || 'Not set'}
- User's Contract: ${context.contract || 'Not set'}
- Last Command: ${JSON.stringify(context.lastCommand) || 'None'}
- User Just Edged: ${context.userJustEdged ? 'Yes' : 'No'}

TASK:
${phaseInstruction}

OUTPUT INSTRUCTIONS:
You MUST respond ONLY with a single, valid JSON object and nothing else. Do not include markdown, comments, explanations, or any text outside of the JSON object.
The JSON object must have the following structure:
${jsonStructure}

You must always select an appropriate 'mistressMood' from the available list.
For phases without a device command, the 'command' field must be null.`;
};

export const generateNextStep = async (
    phase: SessionPhase,
    context: SessionContext,
    mistressName: string,
    connectionMode: 'estim' | 'handy'
): Promise<SessionStep> => {
    const systemInstruction = generateSystemInstruction(connectionMode, mistressName);
    const userPrompt = generatePrompt(phase, context, connectionMode);

    try {
        const response = await fetch(OLLAMA_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: OLLAMA_MODEL,
                system: systemInstruction,
                prompt: userPrompt,
                format: 'json',
                stream: false,
                options: {
                    temperature: 1.1,
                }
            }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Ollama API Error (${response.status}): ${errorText}`);
        }

        const responseData = await response.json();
        const jsonString = responseData.response;

        if (!jsonString) {
            throw new Error("Received an empty response from Ollama. The local AI may be offline or misconfigured.");
        }

        const parsedResult = JSON.parse(jsonString);

        if (!parsedResult.dialogue || !parsedResult.mistressMood) {
             throw new Error("The AI's response is missing the required 'dialogue' or 'mistressMood' field.");
        }

        return {
            dialogue: parsedResult.dialogue,
            command: parsedResult.command || null,
            action: parsedResult.action || null,
            mistressMood: parsedResult.mistressMood,
            sessionLengthInSteps: parsedResult.sessionLengthInSteps || null,
            obedienceScoreChange: parsedResult.obedienceScoreChange || null,
        };

    } catch (error) {
        console.error("Error generating next step with Ollama:", error);
        if (error instanceof SyntaxError) {
             throw new Error("The AI gave an invalid JSON response. She is displeased. Check the Ollama server logs.");
        }
        if (error instanceof Error) {
            if (error.message.includes('Failed to fetch')) {
                 throw new Error("Could not connect to the local Ollama server at " + OLLAMA_URL + ". Is it running? IMPORTANT: You may need to configure OLLAMA_ORIGINS on your server to allow requests from the browser.");
            }
            throw error;
        }
        throw new Error("The connection to the local AI is unstable.");
    }
};