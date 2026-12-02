import React, { useEffect, useMemo, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Megaphone,
  Plus,
  Search,
  Send,
  Trash2,
  Unlock,
  User as UserIcon,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { Button, Input, Modal } from './UI';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { dispatchCustomWebPush } from '../utils/pushSync';
import { deleteStudentPollCascade } from '../utils/firestoreCleanup';
import {
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  StudentMessage,
  StudentPoll,
  StudentPollTargetLevel,
  StudentPollVote,
  StudentProfile,
} from '../types';

export type SupervisorCommsTab = 'broadcast' | 'direct' | 'polls';

export interface DirectMessageTarget {
  uid: string;
  fullName: string;
  level?: GradeLevel;
  className?: string;
}

interface SupervisorCommsAndPollsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  initialTab?: SupervisorCommsTab;
  initialDirectTarget?: DirectMessageTarget | null;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function getTimestampMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

function formatArabicTime(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'الآن';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `منذ ${diffHrs} سا`;
  try {
    return new Intl.DateTimeFormat('ar-DZ', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

const TARGET_LEVEL_LABEL = (level: 'all' | GradeLevel | 'direct') => {
  if (level === 'all') return 'جميع الطلبة (كل المستويات)';
  if (level === 'direct') return 'رسالة خاصة';
  return GRADE_LEVEL_LABELS[level] || level;
};

export const SupervisorCommsAndPollsModal: React.FC<SupervisorCommsAndPollsModalProps> = ({
  isOpen,
  onClose,
  user,
  initialTab = 'broadcast',
  initialDirectTarget = null,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SupervisorCommsTab>(initialTab);

  // Sync initial tab & pre-selected student whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    if (initialDirectTarget) {
      setSelectedStudent(initialDirectTarget);
    }
  }, [isOpen, initialTab, initialDirectTarget]);

  // --- Shared Cloud Lists ---
  const [messages, setMessages] = useState<StudentMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentsRestricted, setStudentsRestricted] = useState(false);

  const [polls, setPolls] = useState<StudentPoll[]>([]);
  const [isLoadingPolls, setIsLoadingPolls] = useState(false);
  const [votesByPoll, setVotesByPoll] = useState<Record<string, StudentPollVote[]>>({});
  const [expandedPollId, setExpandedPollId] = useState<string | null>(null);
  const [loadingExpandedVotes, setLoadingExpandedVotes] = useState(false);

  // --- Tab 1: Broadcast Notification / Group Message Form ---
  const [broadcastKind, setBroadcastKind] = useState<'notification' | 'message'>('notification');
  const [broadcastLevel, setBroadcastLevel] = useState<'all' | GradeLevel>('all');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  // --- Tab 2: Direct Message to Student Form ---
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<DirectMessageTarget | null>(
    initialDirectTarget
  );
  const [directTitle, setDirectTitle] = useState('');
  const [directBody, setDirectBody] = useState('');
  const [isSendingDirect, setIsSendingDirect] = useState(false);

  // --- Tab 3: Create Poll Form ---
  const [pollTitle, setPollTitle] = useState('');
  const [pollDescription, setPollDescription] = useState('');
  const [pollTargetLevel, setPollTargetLevel] = useState<StudentPollTargetLevel>('all');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [isCreatingPoll, setIsCreatingPoll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedBroadcastIds, setSelectedBroadcastIds] = useState<string[]>([]);
  const [selectedDirectIds, setSelectedDirectIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // 1) Subscribe to all sent messages
  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) return;
    setIsLoadingMessages(true);
    const unsub = onSnapshot(
      collection(db, 'studentMessages'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentMessage)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setMessages(list);
        setIsLoadingMessages(false);
      },
      (error) => {
        setIsLoadingMessages(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentMessages');
        } catch {
          onNotify('تعذر تحميل سجل الرسائل والإشعارات.', 'error');
        }
      }
    );
    return () => unsub();
  }, [isOpen, user?.uid, user?.emailVerified]);

  // 2) Subscribe to registered student profiles (admin-only per firestore.rules)
  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) return;
    const isAdminUser = (user.email || '').trim().toLowerCase() === 'faresphysique27@gmail.com';
    if (!isAdminUser) {
      setStudents([]);
      setIsLoadingStudents(false);
      setStudentsRestricted(true);
      return;
    }

    setStudentsRestricted(false);
    setIsLoadingStudents(true);
    const q = query(
      collection(db, 'studentProfiles'),
      where('level', 'in', ['1am', '2am', '3am', '4am'])
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentProfile)
          .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'ar'));
        setStudents(list);
        setStudentsRestricted(false);
        setIsLoadingStudents(false);
      },
      (error) => {
        setIsLoadingStudents(false);
        const code = (error as { code?: string } | null)?.code;
        if (code === 'permission-denied') {
          setStudents([]);
          setStudentsRestricted(true);
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentProfiles');
        } catch {
          onNotify('تعذر تحميل قائمة التلاميذ المسجلين.', 'error');
        }
      }
    );
    return () => unsub();
  }, [isOpen, user?.uid, user?.email, user?.emailVerified]);

  // 3) Subscribe to all polls
  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) return;
    setIsLoadingPolls(true);
    const unsub = onSnapshot(
      collection(db, 'studentPolls'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentPoll)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setPolls(list);
        setIsLoadingPolls(false);
      },
      (error) => {
        setIsLoadingPolls(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentPolls');
        } catch {
          onNotify('تعذر تحميل الاستفتاءات.', 'error');
        }
      }
    );
    return () => unsub();
  }, [isOpen, user?.uid, user?.emailVerified]);

  // 4) Subscribe on-demand to individual voters for whichever poll is expanded (counts come from poll.optionCounts / poll.totalVotes)
  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified || !expandedPollId) {
      setLoadingExpandedVotes(false);
      return;
    }
    setLoadingExpandedVotes(true);
    const q = query(
      collection(db, 'studentPolls', expandedPollId, 'votes'),
      where('pollId', '==', expandedPollId)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StudentPollVote);
        setVotesByPoll((prev) => ({ ...prev, [expandedPollId]: list }));
        setLoadingExpandedVotes(false);
      },
      () => {
        setLoadingExpandedVotes(false);
      }
    );
    return () => unsub();
  }, [isOpen, user?.uid, user?.emailVerified, expandedPollId]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        GRADE_LEVEL_LABELS[s.level].toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const broadcastMessages = useMemo(
    () => messages.filter((m) => m.recipientType === 'broadcast'),
    [messages]
  );

  const directMessages = useMemo(
    () => messages.filter((m) => m.recipientType === 'direct'),
    [messages]
  );

  // Keep selected message IDs pruned to currently existing messages & clear when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedBroadcastIds([]);
      setSelectedDirectIds([]);
      return;
    }
    const validIds = new Set(messages.map((m) => m.messageId));
    setSelectedBroadcastIds((prev) => prev.filter((id) => validIds.has(id)));
    setSelectedDirectIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [isOpen, messages]);

  // --- Handlers ---
  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || isSendingBroadcast) return;
    const cleanTitle = broadcastTitle.trim().slice(0, 120);
    const cleanBody = broadcastBody.trim().slice(0, 1000);
    if (!cleanTitle || !cleanBody) {
      onNotify('يرجى إدخال عنوان ونص الرسالة أو الإشعار.', 'error');
      return;
    }

    setIsSendingBroadcast(true);
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const senderName = (user.displayName || 'الأستاذ المشرف').slice(0, 100);
    const targetName = TARGET_LEVEL_LABEL(broadcastLevel).slice(0, 80);

    try {
      await setDoc(doc(db, 'studentMessages', messageId), {
        messageId,
        senderId: user.uid,
        senderName,
        recipientType: 'broadcast',
        kind: broadcastKind,
        targetUid: '',
        targetName,
        targetLevel: broadcastLevel,
        title: cleanTitle,
        body: cleanBody,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      void dispatchCustomWebPush(user, {
        title:
          broadcastKind === 'notification'
            ? `إشعار من الأستاذ: ${cleanTitle}`
            : `رسالة جماعية: ${cleanTitle}`,
        body: cleanBody.slice(0, 160),
        targetLevel: broadcastLevel,
        url: '/?student_app=1',
        tag: messageId,
      });

      setBroadcastTitle('');
      setBroadcastBody('');
      onNotify(
        broadcastKind === 'notification'
          ? `تم إرسال الإشعار العام بنجاح إلى: ${targetName}`
          : `تم إرسال الرسالة الجماعية بنجاح إلى: ${targetName}`
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `studentMessages/${messageId}`);
      } catch {
        onNotify('تعذر إرسال الإشعار/الرسالة الجماعية. تأكد من صلاحية المشرف.', 'error');
      }
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const handleSendDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || !selectedStudent || isSendingDirect) return;
    const cleanTitle = directTitle.trim().slice(0, 120);
    const cleanBody = directBody.trim().slice(0, 1000);
    if (!cleanTitle || !cleanBody) {
      onNotify('يرجى كتابة عنوان ونص الرسالة الخاصة.', 'error');
      return;
    }

    setIsSendingDirect(true);
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const senderName = (user.displayName || 'الأستاذ المشرف').slice(0, 100);

    try {
      await setDoc(doc(db, 'studentMessages', messageId), {
        messageId,
        senderId: user.uid,
        senderName,
        recipientType: 'direct',
        kind: 'message',
        targetUid: selectedStudent.uid,
        targetName: selectedStudent.fullName.slice(0, 80),
        targetLevel: 'direct',
        title: cleanTitle,
        body: cleanBody,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      void dispatchCustomWebPush(user, {
        title: `رسالة خاصة من الأستاذ: ${cleanTitle}`,
        body: cleanBody.slice(0, 160),
        targetLevel: 'direct',
        targetUid: selectedStudent.uid,
        url: '/?student_app=1',
        tag: messageId,
      });

      setDirectTitle('');
      setDirectBody('');
      onNotify(`تم إرسال الرسالة الخاصة وإشعار التلميذ ${selectedStudent.fullName} بنجاح!`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `studentMessages/${messageId}`);
      } catch {
        onNotify('تعذر إرسال الرسالة الخاصة حالياً.', 'error');
      }
    } finally {
      setIsSendingDirect(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    setBusyId(messageId);
    try {
      await deleteDoc(doc(db, 'studentMessages', messageId));
      setSelectedBroadcastIds((prev) => prev.filter((id) => id !== messageId));
      setSelectedDirectIds((prev) => prev.filter((id) => id !== messageId));
      onNotify('تم حذف الرسالة.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `studentMessages/${messageId}`);
      } catch {
        onNotify('تعذر حذف الرسالة.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const toggleMessageSelection = (
    messageId: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) =>
      prev.includes(messageId) ? prev.filter((id) => id !== messageId) : [...prev, messageId]
    );
  };

  const toggleSelectAllMessages = (
    items: StudentMessage[],
    selectedIds: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (items.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const allSelected = items.every((m) => selectedSet.has(m.messageId));
    setter(allSelected ? [] : items.map((m) => m.messageId));
  };

  const handleBulkDeleteMessages = async (
    idsToDelete: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (idsToDelete.length === 0 || isBulkDeleting) return;
    setIsBulkDeleting(true);
    try {
      const results = await Promise.allSettled(
        idsToDelete.map((id) => deleteDoc(doc(db, 'studentMessages', id)))
      );
      const failedIds: string[] = [];
      let deletedCount = 0;
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          deletedCount += 1;
        } else {
          failedIds.push(idsToDelete[idx]);
        }
      });
      setter(failedIds);
      if (failedIds.length === 0) {
        onNotify(`تم حذف ${deletedCount} رسالة بنجاح.`);
      } else if (deletedCount > 0) {
        onNotify(`تم حذف ${deletedCount} رسالة وتعذر حذف ${failedIds.length}.`, 'error');
      } else {
        onNotify('تعذر حذف الرسائل المحددة.', 'error');
      }
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || isCreatingPoll) return;
    const cleanTitle = pollTitle.trim().slice(0, 140);
    const cleanDesc = pollDescription.trim().slice(0, 500);
    const cleanOptions = pollOptions
      .map((opt) => opt.trim().slice(0, 120))
      .filter((opt) => opt.length > 0)
      .slice(0, 6);

    if (cleanTitle.length < 3) {
      onNotify('يرجى كتابة موضوع أو سؤال الاستفتاء (3 أحرف على الأقل).', 'error');
      return;
    }
    if (cleanOptions.length < 2) {
      onNotify('يرجى إدخال خيارين على الأقل للتصويت.', 'error');
      return;
    }

    setIsCreatingPoll(true);
    const pollId = `poll_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const creatorName = (user.displayName || 'الأستاذ المشرف').slice(0, 100);

    try {
      const payload: Record<string, unknown> = {
        pollId,
        creatorId: user.uid,
        creatorName,
        title: cleanTitle,
        targetLevel: pollTargetLevel,
        options: cleanOptions,
        optionCounts: cleanOptions.map(() => 0),
        totalVotes: 0,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanDesc) {
        payload.description = cleanDesc;
      }

      await setDoc(doc(db, 'studentPolls', pollId), payload);

      void dispatchCustomWebPush(user, {
        title: `استفتاء جديد: ${cleanTitle}`,
        body: 'شارك برأيك الآن عبر زر التصويت على الاستفتاء في تطبيق التلميذ!',
        targetLevel: pollTargetLevel,
        url: '/?student_app=1',
        tag: pollId,
      });

      setPollTitle('');
      setPollDescription('');
      setPollOptions(['', '']);
      onNotify('تم نشر الاستفتاء وإرسال إشعار للطلبة بنجاح!');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `studentPolls/${pollId}`);
      } catch {
        onNotify('تعذر نشر الاستفتاء. تأكد من صلاحية المشرف.', 'error');
      }
    } finally {
      setIsCreatingPoll(false);
    }
  };

  const handleTogglePollStatus = async (poll: StudentPoll) => {
    setBusyId(poll.pollId);
    const nextStatus = poll.status === 'open' ? 'closed' : 'open';
    try {
      await updateDoc(doc(db, 'studentPolls', poll.pollId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(nextStatus === 'closed' ? 'تم إغلاق التصويت في الاستفتاء.' : 'تمت إعادة فتح الاستفتاء.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `studentPolls/${poll.pollId}`);
      } catch {
        onNotify('تعذر تحديث حالة الاستفتاء.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    setBusyId(pollId);
    try {
      await deleteStudentPollCascade(pollId);
      onNotify('تم حذف الاستفتاء وجميع أصواته.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `studentPolls/${pollId}`);
      } catch {
        onNotify('تعذر حذف الاستفتاء.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="مركز الإشعارات والرسائل والاستفتاءات للتلاميذ"
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#EEF2FA] dark:bg-[#131924]">
          <button
            type="button"
            onClick={() => setActiveTab('broadcast')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'broadcast'
                ? 'bg-white dark:bg-[#1E2534] text-[#0F766E] dark:text-[#6EE7B7] shadow-sm'
                : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F]'
            }`}
          >
            <Megaphone size={15} />
            <span>إشعار / رسالة جماعية</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('direct')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'direct'
                ? 'bg-white dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] shadow-sm'
                : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F]'
            }`}
          >
            <Mail size={15} />
            <span>رسالة خاصة لتلميذ</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('polls')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'polls'
                ? 'bg-white dark:bg-[#1E2534] text-[#B45309] dark:text-[#FCD34D] shadow-sm'
                : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F]'
            }`}
          >
            <Vote size={15} />
            <span>الاستفتاءات ({polls.length})</span>
          </button>
        </div>

        {/* ==================== TAB 1: BROADCAST NOTIFICATION / GROUP MESSAGE ==================== */}
        {activeTab === 'broadcast' && (
          <div className="space-y-4">
            <form
              onSubmit={handleSendBroadcast}
              className="p-4 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    نوع الإرسال
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBroadcastKind('notification')}
                      className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 transition-colors ${
                        broadcastKind === 'notification'
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                      }`}
                    >
                      <Bell size={14} />
                      <span>إشعار عام</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastKind('message')}
                      className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 transition-colors ${
                        broadcastKind === 'message'
                          ? 'bg-[#3949AB] text-white border-[#3949AB]'
                          : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                      }`}
                    >
                      <Users size={14} />
                      <span>رسالة جماعية</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    الفئة المستهدفة
                  </label>
                  <select
                    value={broadcastLevel}
                    onChange={(e) => setBroadcastLevel(e.target.value as 'all' | GradeLevel)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs sm:text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                  >
                    <option value="all">جميع الطلبة (كل المستويات)</option>
                    {GRADE_LEVEL_LIST.map((g) => (
                      <option key={g.value} value={g.value}>
                        تلاميذ {g.label} فقط
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  {broadcastKind === 'notification' ? 'عنوان الإشعار' : 'عنوان الرسالة الجماعية'}
                </label>
                <Input
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value.slice(0, 120))}
                  placeholder={
                    broadcastKind === 'notification'
                      ? 'مثال: تنبيه هام بخصوص تحدي الغد'
                      : 'مثال: مراجعة دروس المقطع الثاني'
                  }
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  <label>نص الرسالة / الإشعار</label>
                  <span className="font-mono text-[11px] text-[#747775]">
                    {broadcastBody.length}/1000
                  </span>
                </div>
                <textarea
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value.slice(0, 1000))}
                  rows={3}
                  maxLength={1000}
                  required
                  placeholder="اكتب المحتوى الذي سيظهر فوراً في إشعارات تطبيق التلاميذ..."
                  className="w-full p-3 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] text-sm text-[#1F1F1F] dark:text-[#E6EAF2] outline-none resize-none"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  icon={Send}
                  disabled={isSendingBroadcast || !broadcastTitle.trim() || !broadcastBody.trim()}
                >
                  {isSendingBroadcast
                    ? 'جاري الإرسال...'
                    : broadcastKind === 'notification'
                    ? 'إرسال إشعار فوري للطلبة'
                    : 'إرسال الرسالة الجماعية'}
                </Button>
              </div>
            </form>

            {/* Broadcast History */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black text-[#444746] dark:text-[#B6C0D2]">
                  سجل الإشعارات والرسائل الجماعية المرسلة ({broadcastMessages.length})
                </h4>
                {broadcastMessages.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBulkDeleting}
                      onClick={() =>
                        toggleSelectAllMessages(
                          broadcastMessages,
                          selectedBroadcastIds,
                          setSelectedBroadcastIds
                        )
                      }
                      className="px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-white dark:bg-[#171D29] text-[11px] font-black text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#F3F6FC] dark:hover:bg-[#1E2534] transition-colors disabled:opacity-50"
                    >
                      تحديد الكل / إلغاء
                    </button>
                    {selectedBroadcastIds.length > 0 && (
                      <button
                        type="button"
                        disabled={isBulkDeleting}
                        onClick={() =>
                          void handleBulkDeleteMessages(
                            selectedBroadcastIds,
                            setSelectedBroadcastIds
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#BA1A1A] text-white text-[11px] font-black hover:bg-[#93000A] transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        <span>
                          {isBulkDeleting
                            ? 'جاري الحذف...'
                            : `حذف المحدد (${selectedBroadcastIds.length})`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              {isLoadingMessages ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-[#747775]">
                  <Loader2 size={16} className="animate-spin" />
                  <span>جاري التحميل...</span>
                </div>
              ) : broadcastMessages.length === 0 ? (
                <p className="py-5 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لم يتم إرسال أي إشعار أو رسالة جماعية بعد.
                </p>
              ) : (
                <div className="max-h-[240px] overflow-y-auto custom-scroll space-y-2 pr-0.5">
                  {broadcastMessages.map((msg) => {
                    const isChecked = selectedBroadcastIds.includes(msg.messageId);
                    return (
                      <div
                        key={msg.messageId}
                        className={`p-3 rounded-2xl border flex items-start justify-between gap-2.5 transition-colors ${
                          isChecked
                            ? 'bg-[#EEF2FA] dark:bg-[#1E273B] border-[#3949AB]'
                            : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isBulkDeleting}
                            onChange={() =>
                              toggleMessageSelection(msg.messageId, setSelectedBroadcastIds)
                            }
                            aria-label={`تحديد الرسالة ${msg.title}`}
                            className="mt-1 w-4 h-4 rounded accent-[#3949AB] cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  msg.kind === 'notification'
                                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]'
                                    : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]'
                                }`}
                              >
                                {msg.kind === 'notification' ? 'إشعار عام' : 'رسالة جماعية'}
                              </span>
                              <span className="text-[#444746] dark:text-[#B6C0D2]">
                                {TARGET_LEVEL_LABEL(msg.targetLevel)}
                              </span>
                              <span className="text-[#747775]">· {formatArabicTime(msg.createdAt)}</span>
                            </div>
                            <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                              {msg.title}
                            </p>
                            <p className="text-xs text-[#444746] dark:text-[#B6C0D2] leading-relaxed whitespace-pre-wrap">
                              {msg.body}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === msg.messageId || isBulkDeleting}
                          onClick={() => handleDeleteMessage(msg.messageId)}
                          title="حذف"
                          className="shrink-0 p-2 rounded-xl text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/50 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: DIRECT MESSAGE TO SPECIFIC STUDENT ==================== */}
        {activeTab === 'direct' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Student Picker Column */}
              <div className="md:col-span-5 p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] flex flex-col gap-2">
                <label className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                  <UserIcon size={14} className="text-[#3949AB]" />
                  <span>اختر التلميذ ({students.length} مسجّل)</span>
                </label>

                <div className="relative">
                  <Search
                    size={14}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775]"
                  />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو القسم..."
                    className="w-full pr-8 pl-3 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-semibold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                  />
                </div>

                {isLoadingStudents ? (
                  <div className="py-6 flex items-center justify-center gap-1.5 text-xs text-[#747775]">
                    <Loader2 size={14} className="animate-spin" />
                    <span>جاري تحميل قائمة التلاميذ...</span>
                  </div>
                ) : studentsRestricted ? (
                  <div className="p-3 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF] leading-relaxed">
                    عرض الدليل الكامل لحسابات التلاميذ المسجلين مخصّص لمدير المنصة فقط لحماية خصوصية التلاميذ. يمكنك إرسال رسائل جماعية حسب المستوى أو مراسلة تلميذ محدد من تبويب الاقتراحات.
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[#747775] dark:text-[#8F99AD]">
                    لا يوجد تلاميذ مسجلون في التطبيق مطابقون للبحث.
                  </p>
                ) : (
                  <div className="max-h-[210px] overflow-y-auto custom-scroll space-y-1 pr-0.5">
                    {filteredStudents.map((st) => {
                      const active = selectedStudent?.uid === st.uid;
                      return (
                        <button
                          key={st.uid}
                          type="button"
                          onClick={() =>
                            setSelectedStudent({
                              uid: st.uid,
                              fullName: st.fullName,
                              level: st.level,
                              className: st.className,
                            })
                          }
                          className={`w-full text-right p-2 rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                              : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/50 text-[#1F1F1F] dark:text-[#E6EAF2]'
                          }`}
                        >
                          <p className="text-xs font-black truncate">{st.fullName}</p>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA4B8] truncate">
                            {GRADE_LEVEL_LABELS[st.level]} · {st.className}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Direct Composer Column */}
              <form
                onSubmit={handleSendDirect}
                className="md:col-span-7 p-4 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3"
              >
                {selectedStudent ? (
                  <div className="p-2.5 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3F4D82] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] truncate">
                        إلى التلميذ: {selectedStudent.fullName}
                      </p>
                      {(selectedStudent.level || selectedStudent.className) && (
                        <p className="text-[11px] font-semibold text-[#3949AB] dark:text-[#B6C4FF]">
                          {selectedStudent.level ? GRADE_LEVEL_LABELS[selectedStudent.level] : ''}
                          {selectedStudent.className ? ` · القسم ${selectedStudent.className}` : ''}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="p-1 rounded-lg text-[#3949AB] dark:text-[#A4B7FF] hover:bg-black/5"
                      title="تغيير التلميذ"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80]">
                    اختر تلميذاً من القائمة الجانبية لإرسال رسالة وإشعار خاص له.
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    عنوان الرسالة
                  </label>
                  <Input
                    value={directTitle}
                    onChange={(e) => setDirectTitle(e.target.value.slice(0, 120))}
                    placeholder="مثال: أحسنت على تفوقك في التحدي!"
                    maxLength={120}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    <label>نص الرسالة الخاصة</label>
                    <span className="font-mono text-[11px] text-[#747775]">
                      {directBody.length}/1000
                    </span>
                  </div>
                  <textarea
                    value={directBody}
                    onChange={(e) => setDirectBody(e.target.value.slice(0, 1000))}
                    rows={4}
                    maxLength={1000}
                    required
                    placeholder="اكتب رسالتك الخاصة لهذا التلميذ..."
                    className="w-full p-3 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] text-sm text-[#1F1F1F] dark:text-[#E6EAF2] outline-none resize-none"
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    icon={Send}
                    disabled={
                      isSendingDirect ||
                      !selectedStudent ||
                      !directTitle.trim() ||
                      !directBody.trim()
                    }
                  >
                    {isSendingDirect ? 'جاري الإرسال...' : 'إرسال الرسالة والإشعار'}
                  </Button>
                </div>
              </form>
            </div>

            {/* Direct Messages History */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black text-[#444746] dark:text-[#B6C0D2]">
                  الرسائل الخاصة المرسلة ({directMessages.length})
                </h4>
                {directMessages.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBulkDeleting}
                      onClick={() =>
                        toggleSelectAllMessages(
                          directMessages,
                          selectedDirectIds,
                          setSelectedDirectIds
                        )
                      }
                      className="px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-white dark:bg-[#171D29] text-[11px] font-black text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#F3F6FC] dark:hover:bg-[#1E2534] transition-colors disabled:opacity-50"
                    >
                      تحديد الكل / إلغاء
                    </button>
                    {selectedDirectIds.length > 0 && (
                      <button
                        type="button"
                        disabled={isBulkDeleting}
                        onClick={() =>
                          void handleBulkDeleteMessages(
                            selectedDirectIds,
                            setSelectedDirectIds
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#BA1A1A] text-white text-[11px] font-black hover:bg-[#93000A] transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        <span>
                          {isBulkDeleting
                            ? 'جاري الحذف...'
                            : `حذف المحدد (${selectedDirectIds.length})`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              {directMessages.length === 0 ? (
                <p className="py-4 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لا توجد رسائل خاصة مرسلة بعد.
                </p>
              ) : (
                <div className="max-h-[190px] overflow-y-auto custom-scroll space-y-2 pr-0.5">
                  {directMessages.map((msg) => {
                    const isChecked = selectedDirectIds.includes(msg.messageId);
                    return (
                      <div
                        key={msg.messageId}
                        className={`p-3 rounded-2xl border flex items-start justify-between gap-2.5 transition-colors ${
                          isChecked
                            ? 'bg-[#EEF2FA] dark:bg-[#1E273B] border-[#3949AB]'
                            : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isBulkDeleting}
                            onChange={() =>
                              toggleMessageSelection(msg.messageId, setSelectedDirectIds)
                            }
                            aria-label={`تحديد الرسالة ${msg.title}`}
                            className="mt-1 w-4 h-4 rounded accent-[#3949AB] cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                              <span className="px-2 py-0.5 rounded-full bg-[#FCE4EC] dark:bg-[#381425] text-[#880E4F] dark:text-[#F48FB1]">
                                إلى: {msg.targetName || 'تلميذ'}
                              </span>
                              <span className="text-[#747775]">· {formatArabicTime(msg.createdAt)}</span>
                            </div>
                            <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                              {msg.title}
                            </p>
                            <p className="text-xs text-[#444746] dark:text-[#B6C0D2] leading-relaxed whitespace-pre-wrap">
                              {msg.body}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === msg.messageId || isBulkDeleting}
                          onClick={() => handleDeleteMessage(msg.messageId)}
                          title="حذف"
                          className="shrink-0 p-2 rounded-xl text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/50 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 3: POLLS & SURVEYS ==================== */}
        {activeTab === 'polls' && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreatePoll}
              className="p-4 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1">
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    موضوع أو سؤال الاستفتاء
                  </label>
                  <Input
                    value={pollTitle}
                    onChange={(e) => setPollTitle(e.target.value.slice(0, 140))}
                    placeholder="مثال: ما هو نوع التحدي المفضل للمسابقة القادمة؟"
                    maxLength={140}
                    required
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    المستهدفون
                  </label>
                  <select
                    value={pollTargetLevel}
                    onChange={(e) => setPollTargetLevel(e.target.value as StudentPollTargetLevel)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                  >
                    <option value="all">جميع الطلبة (كل المستويات)</option>
                    {GRADE_LEVEL_LIST.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label} فقط
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  توضيح إضافي (اختياري)
                </label>
                <Input
                  value={pollDescription}
                  onChange={(e) => setPollDescription(e.target.value.slice(0, 500))}
                  placeholder="أضف شرحاً مختصراً حول موضوع الاستفتاء إن رغبت..."
                  maxLength={500}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    خيارات التصويت (من 2 إلى 6 خيارات)
                  </label>
                  {pollOptions.length < 6 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 text-xs font-black text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                    >
                      <Plus size={13} />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <Input
                        value={opt}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 120);
                          setPollOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
                        }}
                        placeholder={`الخيار ${idx + 1}`}
                        maxLength={120}
                        required={idx < 2}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 rounded-lg text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/40"
                          title="حذف الخيار"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  icon={Vote}
                  disabled={
                    isCreatingPoll ||
                    pollTitle.trim().length < 3 ||
                    pollOptions.filter((o) => o.trim().length > 0).length < 2
                  }
                >
                  {isCreatingPoll ? 'جاري النشر...' : 'نشر الاستفتاء وإرسال إشعار للطلبة'}
                </Button>
              </div>
            </form>

            {/* Live Polls & Real-time Results */}
            <div className="space-y-2">
              <h4 className="text-xs font-black text-[#444746] dark:text-[#B6C0D2] flex items-center gap-1.5">
                <BarChart3 size={14} className="text-[#B45309]" />
                <span>الاستفتاءات المنشورة والنتائج المباشرة ({polls.length})</span>
              </h4>

              {isLoadingPolls ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-[#747775]">
                  <Loader2 size={16} className="animate-spin" />
                  <span>جاري تحميل الاستفتاءات...</span>
                </div>
              ) : polls.length === 0 ? (
                <p className="py-5 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لم تقم بإنشاء أي استفتاء بعد.
                </p>
              ) : (
                <div className="max-h-[290px] overflow-y-auto custom-scroll space-y-2.5 pr-0.5">
                  {polls.map((poll) => {
                    const pollVotes = votesByPoll[poll.pollId] || [];
                    const rawCounts = Array.isArray(poll.optionCounts) ? poll.optionCounts : [];
                    const countsSum = poll.options.reduce(
                      (acc, _, idx) => acc + Number(rawCounts[idx] ?? 0),
                      0
                    );
                    const totalVotes =
                      typeof poll.totalVotes === 'number' ? poll.totalVotes : countsSum;
                    const isExpanded = expandedPollId === poll.pollId;
                    return (
                      <div
                        key={poll.pollId}
                        className="p-3.5 rounded-2xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  poll.status === 'open'
                                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]'
                                    : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#5F6368] dark:text-[#9AA4B8]'
                                }`}
                              >
                                {poll.status === 'open' ? 'مفتوح للتصويت' : 'مغلق'}
                              </span>
                              <span className="text-[#444746] dark:text-[#B6C0D2]">
                                {TARGET_LEVEL_LABEL(poll.targetLevel)}
                              </span>
                              <span className="text-[#3949AB] dark:text-[#A4B7FF] tabular-nums">
                                · {totalVotes} صوت
                              </span>
                              <span className="text-[#747775]">
                                · {formatArabicTime(poll.createdAt)}
                              </span>
                            </div>
                            <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                              {poll.title}
                            </p>
                            {poll.description && (
                              <p className="text-xs text-[#5F6368] dark:text-[#9AA4B8]">
                                {poll.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === poll.pollId}
                              onClick={() => handleTogglePollStatus(poll)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#DADCE0] dark:border-[#39445C] text-[11px] font-bold text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#F3F6FC] dark:hover:bg-[#1E2534]"
                            >
                              {poll.status === 'open' ? <Lock size={12} /> : <Unlock size={12} />}
                              <span>{poll.status === 'open' ? 'إغلاق' : 'إعادة فتح'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === poll.pollId}
                              onClick={() => handleDeletePoll(poll.pollId)}
                              title="حذف الاستفتاء"
                              className="p-1.5 rounded-xl text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/50"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Live Option Result Bars */}
                        <div className="space-y-1.5">
                          {poll.options.map((optLabel, idx) => {
                            const count = Number(rawCounts[idx] ?? 0);
                            const pct =
                              totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            return (
                              <div
                                key={idx}
                                className="relative overflow-hidden rounded-xl border border-[#E0E2EC] dark:border-[#2C3548] bg-[#F8FAFD] dark:bg-[#131924] px-3 py-2"
                              >
                                <div
                                  className="absolute inset-y-0 right-0 bg-[#3949AB]/15 dark:bg-[#5C70E0]/25 transition-all duration-300"
                                  style={{ width: `${pct}%` }}
                                />
                                <div className="relative flex items-center justify-between gap-2 text-xs font-bold">
                                  <span className="text-[#1F1F1F] dark:text-[#E6EAF2]">
                                    {optLabel}
                                  </span>
                                  <span className="font-mono tabular-nums text-[#3949AB] dark:text-[#A4B7FF] shrink-0">
                                    {pct}% ({count})
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {totalVotes > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPollId((prev) =>
                                  prev === poll.pollId ? null : poll.pollId
                                )
                              }
                              className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                            >
                              {isExpanded
                                ? 'إخفاء قائمة المصوّتين'
                                : `عرض المصوّتين (${totalVotes})`}
                            </button>
                            {isExpanded && (
                              <div className="mt-2 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap gap-1.5">
                                {loadingExpandedVotes && pollVotes.length === 0 ? (
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#747775]">
                                    <Loader2 size={12} className="animate-spin" />
                                    <span>جاري تحميل قائمة المصوّتين...</span>
                                  </span>
                                ) : pollVotes.length === 0 ? (
                                  <span className="text-[11px] font-bold text-[#747775]">
                                    لا تتوفر تفاصيل المصوّتين لهذا الاستفتاء.
                                  </span>
                                ) : (
                                  pollVotes.map((v) => (
                                    <span
                                      key={v.uid}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F6FC] dark:bg-[#1E2534] text-[11px] font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                                    >
                                      <CheckCircle2 size={11} className="text-[#006C4C]" />
                                      <span>{v.fullName}</span>
                                      <span className="text-[#747775]">({v.className})</span>
                                      <span className="text-[#3949AB] dark:text-[#A4B7FF]">
                                        ← {poll.options[v.optionIndex] || `#${v.optionIndex + 1}`}
                                      </span>
                                    </span>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
