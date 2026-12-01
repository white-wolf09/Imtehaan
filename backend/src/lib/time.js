// The exam window: upcoming before it opens, closed after it ends, otherwise live.
export function examWindow(exam, now = Date.now()) {
  if (now < new Date(exam.startsAt).getTime()) return 'upcoming';
  if (now > new Date(exam.endsAt).getTime()) return 'closed';
  return 'live';
}

// A student's time runs from the moment they start, but never past the closing time.
export function deadlineFor(submission, exam) {
  const byDuration = new Date(submission.startedAt).getTime() + exam.durationMin * 60000;
  return Math.min(byDuration, new Date(exam.endsAt).getTime());
}
