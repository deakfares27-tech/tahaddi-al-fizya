import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Play,
  Flag,
  Users,
  Copy,
  Check,
  Maximize2,
  QrCode,
  Clock,
  CalendarClock,
  ExternalLink,
  ImageDown,
  Trash2,
  X,
  Plus,
  CheckCircle2,
  Heart,
  Swords,
  Zap,
  Flame,
  Crown,
  RotateCw,
  FlaskConical,
  Trophy,
} from 'lucide-react';
import { Button, Card } from './UI';
import { isTeamBasedLiveMode } from './LiveChallengeWidgets';
import {
  GRADE_LEVEL_LABELS,
  LiveSession,
  SessionParticipant,
  getLiveGameModeDisplayLabel,
  isTwoTeamArenaMode,
} from '../types';
import { computeTeamStandings } from '../utils/teamStats';
import { clampSpeedMinDuration } from '../utils/speedChallenge';

interface MultiSessionDashboardProps {
  sessions: LiveSession[];
  participantsBySession: Record<string, SessionParticipant[]>;
  countdownBySession: Record<string, number>;
  autoLaunchBySession: Record<string, number | null>;
  normalizedBaseUrl: string;
  exportingSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onOpenSetup: () => void;
  onStartSession: (sessionId: string) => void;
  onStartAllWaiting: () => void;
  onFinishSession: (sessionId: string) => void;
  onFinishAllActive: () => void;
  onSyncScheduleAllWaiting: (hhmm: string) => void;
  onClearScheduleAllWaiting: () => void;
  onCloseOrDeleteSession: (session: LiveSession) => void;
  onDownloadResultsImage: (session: LiveSession) => void;
  onOpenStudentPreview?: (sessionId: string) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function formatClockHHMM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatCountdownHMS(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const STATUS_META: Record<
  LiveSession['status'],
  { label: string; textClass: string; surfaceClass: string }
> = {
  waiting: {
    label: 'قاعة الانتظار',
    textClass: 'text-[#1A237E] dark:text-[#DCE2FF]',
    surfaceClass: 'bg-[#E8EAF6] dark:bg-[#252E52]',
  },
  countdown: {
    label: 'عد تنازلي للبدء',
    textClass: 'text-[#8D4E00] dark:text-[#FFCC80]',
    surfaceClass: 'bg-[#FFF3E0] dark:bg-[#332412]',
  },
  active: {
    label: 'جاري الإجابة الآن',
    textClass: 'text-[#00553B] dark:text-[#86EFAC]',
    surfaceClass: 'bg-[#E6F4EA] dark:bg-[#0F2E24]',
  },
  finished: {
    label: 'انتهت المسابقة',
    textClass: 'text-[#444746] dark:text-[#B6C0D2]',
    surfaceClass: 'bg-[#EEF2FA] dark:bg-[#1E2534]',
  },
};

export const MultiSessionDashboard: React.FC<MultiSessionDashboardProps> = ({
  sessions,
  participantsBySession,
  countdownBySession,
  autoLaunchBySession,
  normalizedBaseUrl,
  exportingSessionId,
  onSelectSession,
  onOpenSetup,
  onStartSession,
  onStartAllWaiting,
  onFinishSession,
  onFinishAllActive,
  onSyncScheduleAllWaiting,
  onClearScheduleAllWaiting,
  onCloseOrDeleteSession,
  onDownloadResultsImage,
  onOpenStudentPreview,
  onNotify,
}) => {
  const [qrWallMode, setQrWallMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string>('');
  const [showBulkSchedule, setShowBulkSchedule] = useState(false);
  const [bulkScheduleTime, setBulkScheduleTime] = useState<string>(() =>
    formatClockHHMM(Date.now() + 3 * 60 * 1000)
  );

  const waitingSessions = useMemo(
    () => sessions.filter((s) => s.status === 'waiting'),
    [sessions]
  );
  const activeSessions = useMemo(
    () => sessions.filter((s) => s.status === 'active'),
    [sessions]
  );
  const finishedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'finished'),
    [sessions]
  );

  const totalParticipants = useMemo(
    () =>
      sessions.reduce((sum, s) => sum + (participantsBySession[s.sessionId]?.length || 0), 0),
    [sessions, participantsBySession]
  );

  const handleCopySessionLink = async (sessionId: string) => {
    const link = `${normalizedBaseUrl}/?code=${encodeURIComponent(sessionId)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(sessionId);
      onNotify(`تم نسخ رابط قاعة ${sessionId}`);
      setTimeout(() => setCopiedId((curr) => (curr === sessionId ? '' : curr)), 2000);
    } catch {
      onNotify(`انسخ الرمز يدوياً: ${sessionId}`, 'error');
    }
  };

  const gridColsClass =
    sessions.length === 1
      ? 'grid-cols-1 max-w-2xl mx-auto w-full'
      : qrWallMode && sessions.length >= 3
      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
      : 'grid-cols-1 lg:grid-cols-2';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto custom-scroll pb-2">
      {/* Global Command Strip */}
      <Card className="shrink-0 p-3.5 md:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              لوحة المسابقات الجماعية المتزامنة
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#444746] dark:text-[#B6C0D2] tabular-nums">
              <span>{sessions.length} قاعات مفتوحة</span>
              <span aria-hidden="true">·</span>
              <span>إجمالي التلاميذ: {totalParticipants}</span>
              {waitingSessions.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#3949AB] dark:text-[#A4B7FF]">
                    في الانتظار: {waitingSessions.length}
                  </span>
                </>
              )}
              {activeSessions.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#006C4C] dark:text-[#6EE7B7]">
                    نشطة الآن: {activeSessions.length}
                  </span>
                </>
              )}
              {finishedSessions.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>منتهية: {finishedSessions.length}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waitingSessions.length >= 2 && (
              <Button
                variant="success"
                size="sm"
                icon={Play}
                onClick={onStartAllWaiting}
                className="whitespace-nowrap shrink-0"
              >
                ابدأ جميع القاعات المنتظرة ({waitingSessions.length})
              </Button>
            )}

            {waitingSessions.length >= 2 && (
              <Button
                variant="secondary"
                size="sm"
                icon={CalendarClock}
                onClick={() => setShowBulkSchedule((v) => !v)}
                className="whitespace-nowrap shrink-0"
              >
                توقيت موحّد للجميع
              </Button>
            )}

            {waitingSessions.length > 0 && (
              <Button
                variant={qrWallMode ? 'primary' : 'tonal'}
                size="sm"
                icon={QrCode}
                onClick={() => setQrWallMode((v) => !v)}
                className="whitespace-nowrap shrink-0"
              >
                {qrWallMode ? 'عرض بطاقات المتابعة' : 'شاشة عرض رموز QR'}
              </Button>
            )}

            {activeSessions.length >= 2 && (
              <Button
                variant="danger"
                size="sm"
                icon={Flag}
                onClick={onFinishAllActive}
                className="whitespace-nowrap shrink-0"
              >
                إنهاء جميع القاعات النشطة ({activeSessions.length})
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              onClick={onOpenSetup}
              className="whitespace-nowrap shrink-0"
            >
              إضافة قاعة
            </Button>
          </div>
        </div>

        {/* Optional Bulk Schedule Bar */}
        {showBulkSchedule && waitingSessions.length >= 2 && (
          <div className="pt-2.5 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF]">
                ضبط ساعة بدء موحّدة لجميع القاعات المنتظرة ({waitingSessions.length}):
              </span>
              <input
                type="time"
                dir="ltr"
                value={bulkScheduleTime}
                onChange={(e) => setBulkScheduleTime(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#3949AB] text-xs font-black font-mono text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
              />
              <Button
                size="sm"
                onClick={() => {
                  onSyncScheduleAllWaiting(bulkScheduleTime);
                  setShowBulkSchedule(false);
                }}
              >
                تطبيق على الكل
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClearScheduleAllWaiting();
                  setShowBulkSchedule(false);
                }}
              >
                إلغاء الجدولة (يدوي)
              </Button>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkSchedule(false)}
              className="p-1 rounded-lg text-[#747775] dark:text-[#8F99AD] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534]"
              aria-label="إغلاق شريط الجدولة"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </Card>

      {/* Concurrent Sessions Grid */}
      <div className={`grid gap-3 md:gap-4 ${gridColsClass}`}>
        {sessions.map((sess) => {
          const list = participantsBySession[sess.sessionId] || [];
          const sorted = [...list].sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (sess.gameMode === 'survival') {
              const aLives = a.livesLeft ?? sess.maxLives ?? 3;
              const bLives = b.livesLeft ?? sess.maxLives ?? 3;
              if (bLives !== aLives) return bLives - aLives;
            }
            if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
            return a.totalTimeMs - b.totalTimeMs;
          });
          const finishedCount = list.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0);
          const countdownRem = countdownBySession[sess.sessionId] ?? 0;
          const autoLaunchRem = autoLaunchBySession[sess.sessionId] ?? null;
          const joinUrl = `${normalizedBaseUrl}/?code=${encodeURIComponent(sess.sessionId)}`;
          const statusMeta = STATUS_META[sess.status];
          const teamStandings = isTeamBasedLiveMode(sess.gameMode)
            ? computeTeamStandings(
                list.map((p) => ({
                  id: p.participantId,
                  fullName: p.fullName,
                  className: p.className,
                  score: p.score,
                  correctCount: p.correctCount,
                  answeredCount: p.answeredCount,
                  totalTimeMs: p.totalTimeMs,
                  finished: p.finished,
                  teamId: p.teamId,
                  teamName: p.teamName,
                })),
                sess.questions.length,
                sess.gameMode === 'class_battle' ? sess.battleClasses : undefined
              )
            : [];
          const survivorsCount =
            sess.gameMode === 'survival'
              ? list.filter((p) => !p.eliminated && p.livesLeft !== 0).length
              : 0;

          return (
            <Card
              key={sess.sessionId}
              className="p-4 flex flex-col justify-between gap-3 transition-colors hover:border-[#3949AB]/50 dark:hover:border-[#8FA4FF]/50"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="font-black text-[#3949AB] dark:text-[#A4B7FF]">
                      {GRADE_LEVEL_LABELS[sess.level]}
                    </span>
                    <span aria-hidden="true" className="text-[#C4C7C5] dark:text-[#39445C]">
                      ·
                    </span>
                    <span className={`font-black ${statusMeta.textClass}`}>
                      {statusMeta.label}
                    </span>
                    {sess.gameMode && sess.gameMode !== 'classic' && (
                      <>
                        <span aria-hidden="true" className="text-[#C4C7C5] dark:text-[#39445C]">
                          ·
                        </span>
                        <span className="text-[#444746] dark:text-[#B6C0D2] inline-flex items-center gap-1">
                          {sess.gameMode === 'teams' ||
                          sess.gameMode === 'class_battle' ||
                          isTwoTeamArenaMode(sess.gameMode) ? (
                            <Swords size={12} />
                          ) : sess.gameMode === 'pass_torch' ? (
                            <Flame size={12} />
                          ) : sess.gameMode === 'millionaire' ? (
                            <Crown size={12} />
                          ) : sess.gameMode === 'surprise_wheel' ? (
                            <RotateCw size={12} />
                          ) : sess.gameMode === 'equation_balance' ? (
                            <FlaskConical size={12} />
                          ) : sess.gameMode === 'knockout_wheel' ? (
                            <Trophy size={12} />
                          ) : (
                            <Heart size={12} />
                          )}
                          {getLiveGameModeDisplayLabel(sess.gameMode, sess.arenaTheme)}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                    {sess.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6368] dark:text-[#8F99AD] font-semibold tabular-nums">
                    <span>
                      الرمز:{' '}
                      <strong className="font-mono text-[#1A237E] dark:text-[#DCE2FF] tracking-wider">
                        {sess.sessionId}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{sess.questions.length} سؤال</span>
                    <span aria-hidden="true">·</span>
                    {sess.speedChallenge ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]">
                        <Zap size={12} />
                        تحدي سريع ({sess.questionDurationSeconds}ث ←{' '}
                        {clampSpeedMinDuration(
                          sess.questionDurationSeconds,
                          sess.speedMinDurationSeconds
                        )}
                        ث)
                      </span>
                    ) : (
                      <span>{sess.questionDurationSeconds} ث/سؤال</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectSession(sess.sessionId)}
                    title="فتح القاعة بملء الشاشة"
                    className="p-2 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#DCE2F7] dark:hover:bg-[#2B354A] transition-colors"
                  >
                    <Maximize2 size={15} />
                  </button>
                  {(sess.status === 'waiting' || sess.status === 'finished') && (
                    <button
                      type="button"
                      onClick={() => onCloseOrDeleteSession(sess)}
                      title={sess.status === 'waiting' ? 'حذف القاعة' : 'إزالة من اللوحة'}
                      className="p-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] text-[#747775] dark:text-[#8F99AD] hover:text-[#BA1A1A] dark:hover:text-[#FF8A80] hover:bg-[#FFDAD6]/50 dark:hover:bg-[#3B171B] transition-colors"
                    >
                      {sess.status === 'waiting' ? <Trash2 size={15} /> : <X size={15} />}
                    </button>
                  )}
                </div>
              </div>

              {/* Card Body by Status */}
              {sess.status === 'waiting' && (
                <div
                  className={`flex ${
                    qrWallMode
                      ? 'flex-col items-center text-center gap-3 py-1'
                      : 'flex-col sm:flex-row items-center gap-4'
                  }`}
                >
                  <div className="p-2.5 bg-white rounded-2xl border border-[#C5CAE9] dark:border-[#3F4D82] shrink-0">
                    <QRCodeSVG
                      value={joinUrl}
                      size={qrWallMode ? 176 : 128}
                      level="M"
                      marginSize={2}
                      bgColor="#ffffff"
                      fgColor="#1A237E"
                    />
                  </div>

                  <div
                    className={`flex-1 min-w-0 space-y-2.5 w-full ${
                      qrWallMode ? 'text-center' : 'text-right'
                    }`}
                  >
                    <div
                      className={`flex flex-wrap items-center gap-2 ${
                        qrWallMode ? 'justify-center' : 'justify-between'
                      }`}
                    >
                      <span className="font-mono text-xl font-black tracking-widest text-[#1A237E] dark:text-[#DCE2FF]">
                        {sess.sessionId}
                      </span>
                      <span className="text-xs font-black text-[#00553B] dark:text-[#86EFAC] inline-flex items-center gap-1 tabular-nums">
                        <Users size={14} />
                        {list.length} منضم
                      </span>
                    </div>

                    {autoLaunchRem !== null && sess.autoLaunchAtMs ? (
                      <div className="px-3 py-1.5 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-bold flex items-center justify-between gap-2 tabular-nums">
                        <span className="text-[#444746] dark:text-[#B6C0D2] inline-flex items-center gap-1">
                          <Clock size={13} />
                          بدء آلي ({formatClockHHMM(sess.autoLaunchAtMs)})
                        </span>
                        <span
                          className="font-mono font-black text-[#1A237E] dark:text-[#DCE2FF]"
                          dir="ltr"
                        >
                          {formatCountdownHMS(autoLaunchRem)}
                        </span>
                      </div>
                    ) : (
                      <p className="text-xs text-[#5F6368] dark:text-[#8F99AD] font-semibold">
                        {list.length === 0
                          ? 'في انتظار مسح رمز QR من طرف التلاميذ...'
                          : `آخر المنضمين: ${list
                              .slice(-2)
                              .map((p) => p.fullName)
                              .join('، ')}`}
                      </p>
                    )}

                    <div
                      className={`flex flex-wrap gap-1.5 ${
                        qrWallMode ? 'justify-center' : ''
                      }`}
                    >
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={copiedId === sess.sessionId ? Check : Copy}
                        onClick={() => handleCopySessionLink(sess.sessionId)}
                      >
                        {copiedId === sess.sessionId ? 'تم النسخ' : 'نسخ الرابط'}
                      </Button>
                      {onOpenStudentPreview && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={ExternalLink}
                          onClick={() => onOpenStudentPreview(sess.sessionId)}
                        >
                          معاينة
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {sess.status === 'countdown' && (
                <div className="py-5 flex flex-col items-center justify-center gap-2 text-center">
                  <div className="w-20 h-20 rounded-full bg-[#3949AB] text-white flex items-center justify-center ring-4 ring-[#E8EAF6] dark:ring-[#252E52]">
                    <span className="text-4xl font-black tabular-nums">{countdownRem}</span>
                  </div>
                  <p className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF]">
                    تبدأ الأسئلة تلقائياً لـ {list.length} تلميذ...
                  </p>
                </div>
              )}

              {(sess.status === 'active' || sess.status === 'finished') && (
                <div className="space-y-2.5">
                  {/* Compact Live Stats */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#444746] dark:text-[#B6C0D2] tabular-nums bg-[#F8FAFD] dark:bg-[#131924] px-3 py-2 rounded-xl border border-[#E0E2EC] dark:border-[#2C3548]">
                    <span className="inline-flex items-center gap-1.5">
                      <Users size={14} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                      المشاركون: <strong className="text-[#1F1F1F] dark:text-[#E6EAF2]">{list.length}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-[#006C4C] dark:text-[#6EE7B7]" />
                      أنهوا: <strong className="text-[#00553B] dark:text-[#86EFAC]">{finishedCount}</strong>
                    </span>
                    {sess.gameMode === 'survival' && (
                      <span className="inline-flex items-center gap-1 text-[#BA1A1A] dark:text-[#FF8A80]">
                        <Heart size={13} />
                        الصامدون: {survivorsCount}
                      </span>
                    )}
                  </div>

                  {/* Team leader snippet if team mode */}
                  {isTeamBasedLiveMode(sess.gameMode) && teamStandings.length > 0 && (
                    <div className="px-3 py-2 rounded-xl bg-[#E0F2F1]/60 dark:bg-[#0F2E28] border border-[#80CBC4]/60 dark:border-[#1E5D50] flex items-center justify-between text-xs font-bold">
                      <span className="text-[#004D40] dark:text-[#80CBC4]">
                        {sess.gameMode === 'class_battle' ? 'القسم المتصدر:' : 'الفريق المتصدر:'}{' '}
                        <strong>{teamStandings[0].teamName}</strong>
                      </span>
                      <span className="font-black text-[#006C4C] dark:text-[#6EE7B7] tabular-nums">
                        {teamStandings[0].totalScore} نقطة
                      </span>
                    </div>
                  )}

                  {/* Top 3 Preview */}
                  {sorted.length === 0 ? (
                    <p className="text-xs text-center py-4 text-[#747775] dark:text-[#8F99AD] font-semibold">
                      لم ينضم أي تلميذ إلى هذه القاعة بعد
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {sorted.slice(0, 3).map((p, idx) => (
                        <div
                          key={p.participantId}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-black text-[#3949AB] dark:text-[#A4B7FF] w-5 text-center tabular-nums shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                              {p.fullName}
                            </span>
                            <span className="text-[11px] text-[#747775] dark:text-[#8F99AD] shrink-0">
                              {p.className}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-[11px] text-[#5F6368] dark:text-[#8F99AD]">
                              {p.answeredCount}/{sess.questions.length}
                            </span>
                            <span className="font-black text-[#1A237E] dark:text-[#DCE2FF]">
                              {p.score} ن
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Card Footer Actions */}
              <div className="pt-2.5 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="tonal"
                  size="sm"
                  icon={Maximize2}
                  onClick={() => onSelectSession(sess.sessionId)}
                  className="whitespace-nowrap shrink-0"
                >
                  {sess.status === 'waiting'
                    ? 'إدارة القاعة'
                    : sess.status === 'finished'
                    ? 'الترتيب الكامل'
                    : 'متابعة التفاصيل'}
                </Button>

                <div className="flex flex-wrap items-center gap-1.5">
                  {sess.status === 'waiting' && (
                    <Button
                      variant="success"
                      size="sm"
                      icon={Play}
                      onClick={() => onStartSession(sess.sessionId)}
                      className="whitespace-nowrap shrink-0"
                    >
                      ابدأ ({list.length})
                    </Button>
                  )}

                  {sess.status === 'active' && (
                    <Button
                      variant="danger"
                      size="sm"
                      icon={Flag}
                      onClick={() => onFinishSession(sess.sessionId)}
                      className="whitespace-nowrap shrink-0"
                    >
                      إنهاء
                    </Button>
                  )}

                  {sess.status === 'finished' && sorted.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={ImageDown}
                      disabled={exportingSessionId === sess.sessionId}
                      onClick={() => onDownloadResultsImage(sess)}
                      className="whitespace-nowrap shrink-0"
                    >
                      {exportingSessionId === sess.sessionId ? 'جاري التجهيز...' : 'تحميل كصورة'}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
