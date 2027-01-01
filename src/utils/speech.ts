/**
 * Friendly speech & answer helpers tailored for everyday Nigerian heritage learners.
 */

export function speakPhrase(text: string, phoneticFallback?: string): void {
  if (typeof window === 'undefined') return;
  const spoken = (phoneticFallback || text || '').trim();
  if (!spoken) return;

  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.rate = 0.84;
      utterance.pitch = 1.0;
      utterance.lang = 'en-NG';
      window.speechSynthesis.speak(utterance);
      return;
    } catch {
      // Fall through cleanly if browser speech synthesis is blocked
    }
  }
}

/**
 * Accent-forgiving validation matching backend answerValidator.js rules,
 * while also letting learners type plain ASCII (e.g. "Enierebe" for "Ẹniẹrẹbe")
 * without being penalized if they don't have a Nigerian language keyboard installed.
 */
export function normalizeLearnerAnswer(input: string): string {
  if (!input) return '';
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ẹ/g, 'e')
    .replace(/ị/g, 'i')
    .replace(/ọ/g, 'o')
    .replace(/ụ/g, 'u')
    .replace(/ạ/g, 'a')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?'"]/g, '')
    .replace(/\s+/g, ' ');
}

export function isLearnerAnswerCorrect(
  userInput: string,
  correctAnswer: string,
  acceptableAnswers: string[] = []
): boolean {
  const normalizedUser = normalizeLearnerAnswer(userInput);
  if (!normalizedUser) return false;
  if (normalizedUser === normalizeLearnerAnswer(correctAnswer)) return true;
  return acceptableAnswers.some((ans) => normalizeLearnerAnswer(ans) === normalizedUser);
}
