import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Eye, EyeOff, HelpCircle, X } from 'lucide-react';
import type { Locale } from '../i18n';
import { getQuestionsByTopic, SelfCheckTopic } from '../chemistry/selfChecks';

interface SelfCheckPanelProps {
  topic: SelfCheckTopic;
  locale: Locale;
  reactionId?: string;
  variant?: 'rail' | 'presenter';
  /** Render only the inner question cards (used when caller provides a lazy <details> shell). */
  bare?: boolean;
}

export const SelfCheckPanel: React.FC<SelfCheckPanelProps> = ({
  topic,
  locale,
  reactionId,
  variant = 'rail',
  bare = false
}) => {
  const questions = useMemo(() => getQuestionsByTopic(topic, reactionId), [topic, reactionId]);
  const [selectedById, setSelectedById] = useState<Record<string, string>>({});
  const [presenterOpen, setPresenterOpen] = useState<boolean>(false);
  const [presenterRevealed, setPresenterRevealed] = useState<boolean>(false);

  // Reset manual reveal whenever the teacher switches to a different reaction
  useEffect(() => {
    setPresenterRevealed(false);
  }, [reactionId, topic]);

  if (questions.length === 0) return null;

  if (variant === 'presenter') {
    const q = questions[0];
    const chosen = selectedById[q.id];

    return (
      <div className="presenter-quiz-dock">
        {presenterOpen && (
          <section
            className="presenter-quiz-card"
            role="dialog"
            aria-label={locale === 'vi' ? 'Câu hỏi kiểm tra lớp học' : 'Classroom check question'}
          >
            <div className="presenter-quiz-head">
              <span className="section-heading">
                {locale === 'vi' ? 'Câu hỏi lớp học' : 'Class Check'}
              </span>
              <button
                type="button"
                className="inspector-close"
                aria-label={locale === 'vi' ? 'Đóng câu hỏi' : 'Close question'}
                onClick={() => setPresenterOpen(false)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <p className="self-check-prompt">{q.prompt[locale]}</p>

            <div className="self-check-options" role="group">
              {q.options.map((opt) => {
                const isPicked = chosen === opt.id;
                const showRight = presenterRevealed && opt.id === q.correctId;
                const showWrong = presenterRevealed && isPicked && opt.id !== q.correctId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`self-check-opt ${isPicked && !presenterRevealed ? 'is-picked' : ''} ${showRight ? 'is-correct' : ''} ${showWrong ? 'is-wrong' : ''}`}
                    aria-pressed={isPicked}
                    onClick={() =>
                      setSelectedById((prev) => ({
                        ...prev,
                        [q.id]: opt.id
                      }))
                    }
                  >
                    <span className="self-check-opt-text">{opt.label[locale]}</span>
                    {showRight && <Check size={14} aria-hidden="true" />}
                    {showWrong && <X size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div className="presenter-quiz-actions">
              <button
                type="button"
                className={`hud-btn ${presenterRevealed ? 'is-active' : ''}`}
                aria-pressed={presenterRevealed}
                onClick={() => setPresenterRevealed((r) => !r)}
              >
                {presenterRevealed ? (
                  <EyeOff size={14} aria-hidden="true" />
                ) : (
                  <Eye size={14} aria-hidden="true" />
                )}
                <span>
                  {presenterRevealed
                    ? locale === 'vi'
                      ? 'Ẩn đáp án'
                      : 'Hide answer'
                    : locale === 'vi'
                      ? 'Hiện đáp án'
                      : 'Reveal answer'}
                </span>
              </button>
            </div>

            {presenterRevealed && (
              <p className="body-copy-sm self-check-rationale" role="status" aria-live="polite">
                <strong>{locale === 'vi' ? 'Giải thích: ' : 'Explanation: '}</strong>
                {q.explanation[locale]}
              </p>
            )}
          </section>
        )}

        <button
          type="button"
          className={`presenter-quiz-trigger ${presenterOpen ? 'is-active' : ''}`}
          aria-expanded={presenterOpen}
          onClick={() => setPresenterOpen((o) => !o)}
        >
          <HelpCircle size={14} aria-hidden="true" />
          <span>{locale === 'vi' ? 'Câu hỏi lớp' : 'Class Question'}</span>
        </button>
      </div>
    );
  }

  const questionCards = (
    <div className="details-content">
      {questions.map((q, idx) => {
        const chosen = selectedById[q.id];
        const isCorrect = chosen === q.correctId;
        return (
          <div key={q.id} className="self-check-card">
            <p className="self-check-prompt">
              <strong>
                {locale === 'vi' ? `Câu ${idx + 1}: ` : `Q${idx + 1}: `}
              </strong>
              {q.prompt[locale]}
            </p>

            <div className="self-check-options" role="group">
              {q.options.map((opt) => {
                const isPicked = chosen === opt.id;
                const showRight = Boolean(chosen) && opt.id === q.correctId;
                const showWrong = isPicked && opt.id !== q.correctId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`self-check-opt ${showRight ? 'is-correct' : ''} ${showWrong ? 'is-wrong' : ''}`}
                    aria-pressed={isPicked}
                    onClick={() =>
                      setSelectedById((prev) => ({
                        ...prev,
                        [q.id]: opt.id
                      }))
                    }
                  >
                    <span className="self-check-opt-text">{opt.label[locale]}</span>
                    {showRight && <Check size={14} aria-hidden="true" />}
                    {showWrong && <X size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            {chosen && (
              <p className="body-copy-sm self-check-rationale" role="status" aria-live="polite">
                <strong>
                  {isCorrect
                    ? locale === 'vi'
                      ? 'Chính xác. '
                      : 'Correct. '
                    : locale === 'vi'
                      ? 'Chưa đúng. '
                      : 'Not quite. '}
                </strong>
                {q.explanation[locale]}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );

  if (bare) {
    return questionCards;
  }

  return (
    <section className="monograph-section">
      <details className="details-disclosure self-check-disclosure">
        <summary className="details-summary">
          <span>
            {locale === 'vi'
              ? `Tự kiểm tra 3D (${questions.length} câu hỏi)`
              : `3D Self-Check (${questions.length} ${questions.length === 1 ? 'question' : 'questions'})`}
          </span>
          <ChevronDown size={14} className="details-chevron" aria-hidden="true" />
        </summary>

        {questionCards}
      </details>
    </section>
  );
};

export default SelfCheckPanel;
