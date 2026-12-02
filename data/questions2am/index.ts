import { Question } from '../../types';
import { QUESTIONS_2AM_MCQ } from './mcq';
import { QUESTIONS_2AM_TRUE_FALSE } from './trueFalse';
import { QUESTIONS_2AM_MATCHING } from './matching';
import { QUESTIONS_2AM_DRAG_FILL } from './dragFill';
import { QUESTIONS_2AM_DRAG_WORD } from './dragWord';
import { QUESTIONS_2AM_CLASSIFY } from './classify';
import { QUESTIONS_2AM_ORDERING } from './ordering';
import { QUESTIONS_2AM_FIND_ERROR } from './findError';

/**
 * بنك الأسئلة المعزز للسنة الثانية متوسط (المقطع التعلمي 01: المادة وتحولاتها)
 * مبني على المذكرات الأربع المرفقة:
 *  - التحولات الفيزيائية والكيميائية
 *  - انحفاظ الكتلة
 *  - تفسير التحول الكيميائي بالنموذج المجهري
 *  - الرموز الكيميائية
 *
 * المجموع المضاف: 411 سؤالاً (64 اختيار متعدد + 50 صح وخطأ + 50 ربط + 50 سحب لإكمال العبارة
 * + 50 سحب الكلمات/الحروف + 49 تصنيف + 49 ترتيب تسلسلي + 49 اكتشف الخطأ)
 * ليصبح المجموع الكلي للسنة الثانية متوسط: 70 اختيار متعدد و 50 لكل نمط من الأنماط السبعة الأخرى (420 سؤالاً).
 */
export const QUESTIONS_2AM_ENRICHED: Question[] = [
  ...QUESTIONS_2AM_MCQ,
  ...QUESTIONS_2AM_TRUE_FALSE,
  ...QUESTIONS_2AM_MATCHING,
  ...QUESTIONS_2AM_DRAG_FILL,
  ...QUESTIONS_2AM_DRAG_WORD,
  ...QUESTIONS_2AM_CLASSIFY,
  ...QUESTIONS_2AM_ORDERING,
  ...QUESTIONS_2AM_FIND_ERROR,
];
