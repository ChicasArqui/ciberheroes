function planAnswer(attempt, level, { questionId, optionId }) {
  if (attempt.status !== 'ACTIVE') {
    return { error: 'ATTEMPT_NOT_ACTIVE' };
  }

  const question = level.questions[attempt.questionIndex];
  if (!question || question.id !== questionId) {
    return { error: 'QUESTION_NOT_CURRENT' };
  }

  const option = question.options.find(item => item.id === optionId);
  if (!option) return { error: 'INVALID_INPUT' };

  const correct = option.id === question.correctOptionId;
  const questionIndex = attempt.questionIndex + (correct ? 1 : 0);
  const shieldsRemaining = attempt.shieldsRemaining - (correct ? 0 : 1);

  let status = 'ACTIVE';
  if (correct && questionIndex === level.questions.length) status = 'PASSED';
  if (!correct && shieldsRemaining === 0) status = 'EXHAUSTED';

  return {
    correct,
    changes: {
      status,
      questionIndex,
      shieldsRemaining,
      lastFeedback: {
        questionId,
        optionId,
        correct,
        text: option.feedback
      }
    }
  };
}

module.exports = { planAnswer };
