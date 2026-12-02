import type { User as FirebaseUser } from 'firebase/auth';
import { hasReachableApiForCurrentRuntime, resolveApiUrl } from './apiClient';
import type {
  LiveSessionQuestion,
  RevealedQuestionSolution,
  SealedAnswerSubmissionPayload,
} from '../types';

async function getRequiredIdToken(user: FirebaseUser | null): Promise<string> {
  if (!user) {
    throw new Error('يرجى تسجيل الدخول بحساب Google أولاً.');
  }
  return user.getIdToken();
}

async function fetchSecurityJson<T>(
  path: string,
  token: string,
  body: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('تعذر الاتصال بخادم التحقق من الإجابات. تأكد من الإنترنت أو من تشغيل الخادم العام.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error(fallbackError);
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || fallbackError);
  }
  return data;
}

export async function sealSessionQuestionsOnServer(
  user: FirebaseUser | null,
  sessionId: string,
  questions: LiveSessionQuestion[]
): Promise<LiveSessionQuestion[]> {
  const token = await getRequiredIdToken(user);
  const res = await fetch(resolveApiUrl('/api/sessions/seal-questions'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ sessionId, questions }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    questions?: LiveSessionQuestion[];
    error?: string;
  };
  if (!res.ok || !Array.isArray(data.questions)) {
    throw new Error(data.error || 'تعذر تشفير إجابات الجلسة على الخادم.');
  }
  return data.questions;
}

export async function checkSealedAnswerOnServer(
  user: FirebaseUser | null,
  sessionId: string,
  questionId: number,
  sealedAnswer: string,
  submission: SealedAnswerSubmissionPayload
): Promise<{ isCorrect: boolean; solution: RevealedQuestionSolution }> {
  if (!hasReachableApiForCurrentRuntime()) {
    throw new Error(
      'هذه الغرفة مشفّرة وتتطلب خادم تحقق عام أو إنشاء غرفة جديدة من لوحة الأستاذ.'
    );
  }
  const token = await getRequiredIdToken(user);
  const data = await fetchSecurityJson<{
    isCorrect?: boolean;
    solution?: RevealedQuestionSolution;
  }>(
    '/api/sessions/check-answer',
    token,
    { sessionId, questionId, sealedAnswer, submission },
    'تعذر التحقق من الإجابة على الخادم.'
  );
  if (typeof data.isCorrect !== 'boolean') {
    throw new Error('تعذر التحقق من الإجابة على الخادم.');
  }
  return {
    isCorrect: data.isCorrect,
    solution: data.solution || {},
  };
}

export async function requestSealedLifelineOnServer(
  user: FirebaseUser | null,
  sessionId: string,
  questionId: number,
  sealedAnswer: string,
  lifeline: 'fifty_fifty' | 'audience'
): Promise<{ hiddenOptions?: number[]; audienceVotes?: number[] }> {
  if (!hasReachableApiForCurrentRuntime()) {
    throw new Error(
      'وسائل المساعدة لهذه الغرفة المشفّرة تتطلب خادم تحقق عام أو إنشاء غرفة جديدة.'
    );
  }
  const token = await getRequiredIdToken(user);
  const data = await fetchSecurityJson<{
    hiddenOptions?: number[];
    audienceVotes?: number[];
  }>(
    '/api/sessions/lifeline',
    token,
    { sessionId, questionId, sealedAnswer, lifeline },
    'تعذر تنفيذ وسيلة المساعدة على الخادم.'
  );
  return {
    hiddenOptions: Array.isArray(data.hiddenOptions) ? data.hiddenOptions : undefined,
    audienceVotes: Array.isArray(data.audienceVotes) ? data.audienceVotes : undefined,
  };
}

export async function shortenShareUrlSecure(
  user: FirebaseUser | null,
  url: string
): Promise<{ shortUrl?: string; error?: string }> {
  try {
    const token = await getRequiredIdToken(user);
    const res = await fetch(resolveApiUrl('/api/shorten-url'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      shortUrl?: string;
      error?: string;
    };
    if (!res.ok || !data.shortUrl) {
      return { error: data.error || 'تعذر تقصير الرابط حالياً.' };
    }
    return { shortUrl: data.shortUrl };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخدمة تقصير الروابط.',
    };
  }
}
