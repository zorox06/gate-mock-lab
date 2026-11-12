function validResponse(kind, response) {
  if (response === null) return true;
  if (kind === 'nat') return Number.isFinite(response);
  return Array.isArray(response) && response.length >= 1 &&
    response.length <= (kind === 'msq' ? 4 : 1) &&
    new Set(response).size === response.length &&
    response.every(value => Number.isInteger(value) && value >= 0 && value < 4);
}

export function grade(key, responses) {
  if (!Array.isArray(responses) || responses.length !== key.length) return null;
  const result = {
    version: 1, earnedThirds: 0, deductedThirds: 0, maxMarks: 0,
    correct: 0, incorrect: 0, creditedMarks: 0, ungradedMarks: 0
  };

  for (const [index, [kind, marks, expected, rule]] of key.entries()) {
    const response = responses[index];
    if (!validResponse(kind, response)) return null;
    result.maxMarks += marks;

    if (rule === 'ungraded') {
      result.ungradedMarks += marks;
      continue;
    }
    if (rule === 'all' || (rule === 'attempted' && response !== null)) {
      result.earnedThirds += marks * 3;
      result.creditedMarks += marks;
      continue;
    }
    if (response === null) continue;

    const isCorrect = kind === 'nat'
      ? response >= expected[0] && response <= expected[1]
      : response.length === expected.length && response.every(value => expected.includes(value));
    if (isCorrect) {
      result.earnedThirds += marks * 3;
      result.correct++;
    } else {
      result.incorrect++;
      if (kind === 'mcq') result.deductedThirds += marks;
    }
  }
  return result;
}
