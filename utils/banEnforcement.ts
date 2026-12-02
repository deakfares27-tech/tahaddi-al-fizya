import { User as FirebaseUser } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  BannedDeviceRecord,
  BannedUserRecord,
  StudentDevicePlatform,
} from '../types';

export interface BanTargetInfo {
  uid?: string;
  email?: string;
  fullName?: string;
  deviceId?: string;
  deviceLabel?: string;
  platform?: StudentDevicePlatform;
  reason?: string;
  sessionId?: string;
}

export interface ActiveBanState {
  isBanned: boolean;
  reason: string;
  matchedBy: 'user' | 'device' | null;
  userRecord: BannedUserRecord | null;
  deviceRecord: BannedDeviceRecord | null;
}

const DEFAULT_BAN_REASON = 'تم حظر هذا الحساب والجهاز من قِبل مشرف تحدي الفيزياء.';

export async function banStudentAndDevice(
  adminUser: FirebaseUser,
  target: BanTargetInfo
): Promise<void> {
  const cleanUid = (target.uid || '').trim();
  const cleanDeviceId = (target.deviceId || '').trim();
  const cleanReason =
    (target.reason || '').trim().slice(0, 240) || DEFAULT_BAN_REASON;
  const adminEmail = (adminUser.email || '').trim().toLowerCase();

  if (!cleanUid && !cleanDeviceId) {
    throw new Error('لا يوجد معرّف حساب أو جهاز لتنفيذ الحظر.');
  }

  const ops: Promise<unknown>[] = [];

  if (cleanUid && !cleanUid.startsWith('bot_')) {
    const payload: Record<string, unknown> = {
      uid: cleanUid.slice(0, 128),
      reason: cleanReason,
      bannedByUid: adminUser.uid,
      bannedByEmail: adminEmail,
      bannedAt: serverTimestamp(),
    };
    if (target.email) payload.email = target.email.trim().slice(0, 200);
    if (target.fullName) payload.fullName = target.fullName.trim().slice(0, 100);
    if (cleanDeviceId) payload.deviceId = cleanDeviceId.slice(0, 128);
    if (target.deviceLabel) payload.deviceLabel = target.deviceLabel.trim().slice(0, 120);

    ops.push(setDoc(doc(db, 'bannedUsers', cleanUid), payload));
    ops.push(deleteDoc(doc(db, 'studentPushSubscriptions', cleanUid)).catch(() => undefined));
    ops.push(deleteDoc(doc(db, 'studentPresence', cleanUid)).catch(() => undefined));

    if (target.sessionId) {
      ops.push(
        deleteDoc(
          doc(db, 'liveSessions', target.sessionId, 'participants', cleanUid)
        ).catch(() => undefined)
      );
    }
  }

  if (cleanDeviceId) {
    const devPayload: Record<string, unknown> = {
      deviceId: cleanDeviceId.slice(0, 128),
      reason: cleanReason,
      bannedByUid: adminUser.uid,
      bannedByEmail: adminEmail,
      bannedAt: serverTimestamp(),
    };
    if (cleanUid && !cleanUid.startsWith('bot_')) devPayload.studentUid = cleanUid.slice(0, 128);
    if (target.email) devPayload.studentEmail = target.email.trim().slice(0, 200);
    if (target.fullName) devPayload.studentName = target.fullName.trim().slice(0, 100);
    if (target.deviceLabel) devPayload.deviceLabel = target.deviceLabel.trim().slice(0, 120);
    if (target.platform) devPayload.platform = target.platform;

    ops.push(setDoc(doc(db, 'bannedDevices', cleanDeviceId), devPayload));
  }

  await Promise.all(ops);
}

export async function unbanStudentOrDevice(target: {
  uid?: string;
  deviceId?: string;
}): Promise<void> {
  const ops: Promise<unknown>[] = [];
  if (target.uid && target.uid.trim()) {
    ops.push(deleteDoc(doc(db, 'bannedUsers', target.uid.trim())));
  }
  if (target.deviceId && target.deviceId.trim()) {
    ops.push(deleteDoc(doc(db, 'bannedDevices', target.deviceId.trim())));
  }
  if (ops.length === 0) return;
  await Promise.all(ops);
}

export async function checkStudentOrDeviceBanned(
  uid: string | null | undefined,
  deviceId: string | null | undefined
): Promise<ActiveBanState> {
  let userRecord: BannedUserRecord | null = null;
  let deviceRecord: BannedDeviceRecord | null = null;

  const cleanUid = (uid || '').trim();
  const cleanDeviceId = (deviceId || '').trim();

  await Promise.all([
    cleanUid
      ? getDoc(doc(db, 'bannedUsers', cleanUid))
          .then((snap) => {
            if (snap.exists()) userRecord = snap.data() as BannedUserRecord;
          })
          .catch(() => undefined)
      : Promise.resolve(),
    cleanDeviceId
      ? getDoc(doc(db, 'bannedDevices', cleanDeviceId))
          .then((snap) => {
            if (snap.exists()) deviceRecord = snap.data() as BannedDeviceRecord;
          })
          .catch(() => undefined)
      : Promise.resolve(),
  ]);

  if (deviceRecord) {
    return {
      isBanned: true,
      reason: deviceRecord.reason || DEFAULT_BAN_REASON,
      matchedBy: 'device',
      userRecord,
      deviceRecord,
    };
  }
  if (userRecord) {
    return {
      isBanned: true,
      reason: userRecord.reason || DEFAULT_BAN_REASON,
      matchedBy: 'user',
      userRecord,
      deviceRecord,
    };
  }
  return {
    isBanned: false,
    reason: '',
    matchedBy: null,
    userRecord: null,
    deviceRecord: null,
  };
}

export function subscribeToStudentBanStatus(
  uid: string | null | undefined,
  deviceId: string | null | undefined,
  onChange: (state: ActiveBanState) => void
): () => void {
  let latestUser: BannedUserRecord | null = null;
  let latestDevice: BannedDeviceRecord | null = null;

  const emit = () => {
    if (latestDevice) {
      onChange({
        isBanned: true,
        reason: latestDevice.reason || DEFAULT_BAN_REASON,
        matchedBy: 'device',
        userRecord: latestUser,
        deviceRecord: latestDevice,
      });
      return;
    }
    if (latestUser) {
      onChange({
        isBanned: true,
        reason: latestUser.reason || DEFAULT_BAN_REASON,
        matchedBy: 'user',
        userRecord: latestUser,
        deviceRecord: null,
      });
      return;
    }
    onChange({
      isBanned: false,
      reason: '',
      matchedBy: null,
      userRecord: null,
      deviceRecord: null,
    });
  };

  const unsubs: Array<() => void> = [];
  const cleanUid = (uid || '').trim();
  const cleanDeviceId = (deviceId || '').trim();

  if (cleanUid) {
    unsubs.push(
      onSnapshot(
        doc(db, 'bannedUsers', cleanUid),
        (snap) => {
          latestUser = snap.exists() ? (snap.data() as BannedUserRecord) : null;
          emit();
        },
        () => {
          // ignore snapshot permission fallback
        }
      )
    );
  }

  if (cleanDeviceId) {
    unsubs.push(
      onSnapshot(
        doc(db, 'bannedDevices', cleanDeviceId),
        (snap) => {
          latestDevice = snap.exists() ? (snap.data() as BannedDeviceRecord) : null;
          emit();
        },
        () => {
          // ignore snapshot permission fallback
        }
      )
    );
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}
