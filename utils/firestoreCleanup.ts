import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '../firebase';

const BATCH_DELETE_LIMIT = 400;

export async function commitDeletesInChunks(refs: DocumentReference[]): Promise<void> {
  if (refs.length === 0) return;
  for (let i = 0; i < refs.length; i += BATCH_DELETE_LIMIT) {
    const slice = refs.slice(i, i + BATCH_DELETE_LIMIT);
    const batch = writeBatch(db);
    slice.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

/**
 * Deletes an online exam together with its subcollections (`chunks`, `attempts`,
 * `submissions`, and per-submission `pdfChunks`) so no orphaned data remains.
 */
export async function deleteOnlineExamCascade(examId: string, totalChunks = 25): Promise<void> {
  if (!examId) return;

  // 1. Delete submissions and their pdfChunks (query uses `where('examId', '==', examId)` per rules)
  // Do NOT swallow subcollection deletion errors: parent must remain if any child doc fails to delete.
  const subSnap = await getDocs(
    query(collection(db, 'onlineExams', examId, 'submissions'), where('examId', '==', examId))
  );
  const pdfChunkRefs: DocumentReference[] = [];
  const submissionRefs: DocumentReference[] = [];

  for (const subDoc of subSnap.docs) {
    submissionRefs.push(subDoc.ref);
    const subData = subDoc.data() as { pdfChunksCount?: number };
    try {
      const pdfSnap = await getDocs(
        query(
          collection(db, 'onlineExams', examId, 'submissions', subDoc.id, 'pdfChunks'),
          where('examId', '==', examId),
          where('submissionId', '==', subDoc.id)
        )
      );
      pdfSnap.docs.forEach((d) => pdfChunkRefs.push(d.ref));
    } catch {
      const fallbackCount = Math.min(25, Math.max(0, Number(subData.pdfChunksCount || 0)));
      for (let i = 0; i < fallbackCount; i++) {
        pdfChunkRefs.push(
          doc(db, 'onlineExams', examId, 'submissions', subDoc.id, 'pdfChunks', `chunk_${i}`)
        );
      }
    }
  }

  await commitDeletesInChunks(pdfChunkRefs);
  await commitDeletesInChunks(submissionRefs);

  // 2. Delete student attempt start-time records
  const attemptsSnap = await getDocs(
    query(collection(db, 'onlineExams', examId, 'attempts'), where('examId', '==', examId))
  );
  await commitDeletesInChunks(attemptsSnap.docs.map((d) => d.ref));

  // 3. Delete uploaded exam document chunks
  const chunksSnap = await getDocs(
    query(collection(db, 'onlineExams', examId, 'chunks'), where('examId', '==', examId))
  );
  if (chunksSnap.docs.length > 0) {
    await commitDeletesInChunks(chunksSnap.docs.map((d) => d.ref));
  } else {
    const count = Math.max(1, Math.min(25, totalChunks || 1));
    const fallbackRefs = Array.from({ length: count }, (_, i) =>
      doc(db, 'onlineExams', examId, 'chunks', `chunk_${i}`)
    );
    await commitDeletesInChunks(fallbackRefs);
  }

  // 4. Delete the parent exam document only after all subcollections succeeded
  await deleteDoc(doc(db, 'onlineExams', examId));
}

/**
 * Deletes a student poll along with all individual vote documents underneath it.
 */
export async function deleteStudentPollCascade(pollId: string): Promise<void> {
  if (!pollId) return;
  const votesSnap = await getDocs(
    query(collection(db, 'studentPolls', pollId, 'votes'), where('pollId', '==', pollId))
  );
  await commitDeletesInChunks(votesSnap.docs.map((d) => d.ref));
  await deleteDoc(doc(db, 'studentPolls', pollId));
}

/**
 * Deletes a live quiz session along with its invite card, participants, and summary docs.
 */
export async function deleteLiveSessionCascade(sessionId: string): Promise<void> {
  if (!sessionId) return;

  await deleteDoc(doc(db, 'challengeInvites', sessionId)).catch(() => {});

  const participantsSnap = await getDocs(
    query(
      collection(db, 'liveSessions', sessionId, 'participants'),
      where('sessionId', '==', sessionId)
    )
  );
  await commitDeletesInChunks(participantsSnap.docs.map((d) => d.ref));

  const movesSnap = await getDocs(
    query(
      collection(db, 'liveSessions', sessionId, 'challengeMoves'),
      where('sessionId', '==', sessionId)
    )
  ).catch(() => null);
  if (movesSnap && movesSnap.docs.length > 0) {
    await commitDeletesInChunks(movesSnap.docs.map((d) => d.ref));
  }

  await Promise.all([
    deleteDoc(doc(db, 'liveSessions', sessionId, 'summary', 'leaderboard')).catch(() => {}),
    deleteDoc(doc(db, 'liveSessions', sessionId, 'summary', 'tournament')).catch(() => {}),
    deleteDoc(doc(db, 'liveSessions', sessionId, 'summary', 'arena')).catch(() => {}),
    deleteDoc(doc(db, 'liveSessions', sessionId, 'summary', 'rematch')).catch(() => {}),
    deleteDoc(doc(db, 'leaderboardSummaries', sessionId)).catch(() => {}),
    deleteDoc(doc(db, 'knockoutTournaments', sessionId)).catch(() => {}),
  ]);

  await deleteDoc(doc(db, 'liveSessions', sessionId));
}
