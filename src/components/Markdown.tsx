// ============================================================
// [START: Безопасный рендер Markdown]
// MarkdownView — единственное место рендера разметки Markdown
// в приложении: детали задачи и предпросмотр в форме.
// Защита от XSS (специальные меры):
//  - rehype-raw НЕ подключён — сырой HTML из описания не
//    рендерится, react-markdown пропускает его как текст;
//  - urlTransform по умолчанию вырезает опасные схемы
//    (javascript: и т.п.), оставляя http/https/mailto;
//  - ссылки получают target="_blank" + rel="noopener noreferrer",
//    а main-процесс открывает их в системном браузере
//    (см. electron/ipc/windows.ts, блок «Внешние ссылки»).
// ============================================================
import { memo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownViewProps {
  /** Markdown-текст (пустая строка или одни пробелы — null). */
  text: string;
}

/**
 * Кастомные рендереры react-markdown. Инлайн-код всегда рендерится
 * span'ом .markdown__code; блочный код различается обёрткой
 * .markdown__pre — стили инлайн-вида внутри неё сбрасываются в CSS.
 */
const markdownComponents: Components = {
  // Ссылки: открываются в системном браузере (не в окне приложения).
  // Опасные схемы (javascript: и пр.) уже вырезаны urlTransform —
  // такой «адрес» приходит пустым, якорь не рендерим вовсе
  a({ children, href }) {
    if (!href) {
      return <>{children}</>;
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  // Инлайн-код: span вместо code, чтобы не наследовать моно-стили pre
  code({ children }) {
    return <span className="markdown__code">{children}</span>;
  },
  // Блочный код: обёртка с горизонтальным скроллом
  pre({ children }) {
    return <div className="markdown__pre">{children}</div>;
  },
  // Заголовки ограничены размерами модалок — никаких «голых» больших h1/h2
  h1({ children }) {
    return <h1 className="markdown__h1">{children}</h1>;
  },
  h2({ children }) {
    return <h2 className="markdown__h2">{children}</h2>;
  },
  h3({ children }) {
    return <h3 className="markdown__h3">{children}</h3>;
  },
  h4({ children }) {
    return <h4 className="markdown__h4">{children}</h4>;
  },
  h5({ children }) {
    return <h5 className="markdown__h5">{children}</h5>;
  },
  h6({ children }) {
    return <h6 className="markdown__h6">{children}</h6>;
  },
  // Таблицы GFM: широкие не ломают модалку — скролл внутри обёртки
  table({ children }) {
    return (
      <div className="markdown__table-wrap">
        <table className="markdown__table">{children}</table>
      </div>
    );
  },
  // Чекбоксы GFM-чек-листов неинтерактивны: клики по ним не должны
  // выглядеть как редактирование задачи. defaultChecked + disabled
  // дают выключенный чекбокс без controlled-предупреждения React.
  input({ checked }) {
    return (
      <input type="checkbox" className="markdown__checkbox" defaultChecked={checked} disabled />
    );
  },
};

/**
 * Безопасно рендерит Markdown-текст (без сырого HTML).
 * Пустой текст (или только пробелы) — ничего не рендерит.
 * @param props.text описание задачи в разметке Markdown
 * @returns блок .markdown с содержимым либо null для пустого текста
 */
export const MarkdownView = memo(function MarkdownView({ text }: MarkdownViewProps) {
  if (text.trim() === '') {
    return null;
  }
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
// ============================================================
// [END: Безопасный рендер Markdown]
// ============================================================
