
import type { SessionRecord } from '../types';

const HISTORY_KEY = 'synara_session_history';

/**
 * Retrieves the session history from local storage.
 * @returns An array of session records, sorted with the most recent first.
 */
export const getSessionHistory = (): SessionRecord[] => {
    try {
        const data = localStorage.getItem(HISTORY_KEY);
        if (data) {
            const history = JSON.parse(data) as SessionRecord[];
            // Sort to ensure newest is first, in case it was stored otherwise
            return history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        }
    } catch (error) {
        console.error("Failed to parse session history:", error);
        // If parsing fails, clear the corrupted data
        localStorage.removeItem(HISTORY_KEY);
    }
    return [];
};

/**
 * Saves a new session record to the history in local storage.
 * @param record The session record to save.
 */
export const saveSession = (record: SessionRecord): void => {
    try {
        const history = getSessionHistory();
        history.unshift(record); // Add new record to the beginning
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (error) {
        console.error("Failed to save session record:", error);
    }
};

/**
 * Clears all session history from local storage.
 */
export const clearHistory = (): void => {
    try {
        localStorage.removeItem(HISTORY_KEY);
    } catch (error) {
        console.error("Failed to clear session history:", error);
    }
};
