import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { Locale } from '../i18n';
import { getQuestionsByTopic, SelfCheckTopic } from '../chemistry/selfChecks';

interface SelfCheckPanelProps {
  topic: SelfCheckTopic;
  locale: Locale;
}

export const SelfCheckPanel: React.FC<SelfCheckPanelProps> = ({ topic, locale }) => {
  const questions = useMemo(() => getQuestionsByTopic(topic), [topic]);
  const [selectedById, setSelectedById] = useState<Record<string, string>>({});

  if (questions.length === 0) return null;

  return (
    <section className="monograph-section">
      <details className="details-disclosure self-check-disclosure">
        <summary className="details-summary">
          <span>
            {locale === 'vi'
              ? `Tự kiểm tra 3D (${questions.length} câu hỏi)`
              : `3D Self-Check (${questions.length} questions)`}
          </span>
          <ChevronDown size={14} className="details-chevron" aria-hidden="true" />
        </summary>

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
      </details>
    </section>
  );
};

export default SelfCheckPanel;
