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
// Чек-боксы GFM-чек-листов: по умолчанию неинтерактивны (предпросмотр
// в форме задачи), но модал деталей передаёт onToggleCheckbox —
// тогда клик по чек-боксу переключает маркер [ ]/[x] в описании
// (чистая логика переключения — src/lib/markdown.ts, toggleCheckboxAt).
// ============================================================
import { memo, useMemo, useRef } from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ATTACHMENT_URL_PREFIX } from '../lib/attachments';
import { AttachmentImage } from './AttachmentImage';

interface MarkdownViewProps {
  /** Markdown-текст (пустая строка или одни пробелы — null). */
  text: string;
  /**
   * Обработчик клика по чек-боксу чек-листа: index — порядковый
   * номер маркера в документе (сверху вниз), тот же, что считает
   * toggleCheckboxAt в src/lib/markdown.ts. Не передан — чек-боксы
   * рендерятся неинтерактивными (предпросмотр в форме задачи).
   */
  onToggleCheckbox?: (index: number) => void;
}

/**
 * urlTransform: пропускает внутренние ссылки вложений attachment:<id>
 * (дефолтный фильтр вырезает незнакомые схемы), остальное — как
 * обычно (http/https/mailto; опасные схемы вырезаны).
 */
function markdownUrlTransform(url: string): string {
  if (url.startsWith(ATTACHMENT_URL_PREFIX)) return url;
  return defaultUrlTransform(url);
}

/**
 * Кастомные рендереры react-markdown. Инлайн-код всегда рендерится
 * span'ом .markdown__code; блочный код различается обёрткой
 * .markdown__pre — стили инлайн-вида внутри неё сбрасываются в CSS.
 * Картинки attachment:<id> (вложения задачи, v1.25.0) рендерятся
 * AttachmentImage — асинхронная загрузка data:-URL из хранилища.
 */
const markdownComponents: Components = {
  // Картинки: вложения — через AttachmentImage, внешние http(s) —
  // обычным <img> (CSP их ограничивает локальными/data: адресами)
  img({ src, alt }) {
    if (typeof src === 'string' && src.startsWith(ATTACHMENT_URL_PREFIX)) {
      return <AttachmentImage id={src.slice(ATTACHMENT_URL_PREFIX.length)} alt={alt ?? ''} className="markdown__img" />;
    }
    return <img src={src} alt={alt ?? ''} className="markdown__img" loading="lazy" />;
  },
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
  // Этот рендерер используется, когда onToggleCheckbox НЕ передан
  // (предпросмотр в форме задачи и прочие места). Интерактивная
  // ветка подменяет input в InteractiveMarkdownView ниже.
  input({ checked }) {
    return (
      <input type="checkbox" className="markdown__checkbox" defaultChecked={checked} disabled />
    );
  },
};

/**
 * Интерактивная ветка рендера (onToggleCheckbox передан): чек-боксы
 * чек-листов кликабельны. Порядковый номер чек-бокса даёт
 * замыкание-счётчик в порядке документа: react-markdown обходит
 * дерево сверху вниз, и рендерер input вызывается для каждого
 * чек-бокса ровно в этом порядке (проверено e2e-тестом; position
 * у узлов react-markdown v10 не передаёт — считаем по вызовам).
 * Счётчик живёт в useRef, а его сброс — в теле компонента на КАЖДЫЙ
 * проход рендера: иначе при повторном рендере с тем же объектом
 * components (useMemo вернул старое замыкание) индексы «уедут».
 * Изменение только чек-бокса — controlled-input: маркер в тексте
 * меняет вызывающая сторона (updateTask), этот слой не мутирует текст.
 */
function InteractiveMarkdownView({
  text,
  onToggleCheckbox,
}: {
  text: string;
  onToggleCheckbox: (index: number) => void;
}) {
  const nextCheckboxIndex = useRef(0);
  // Сброс счётчика на каждый проход рендера — см. комментарий выше
  nextCheckboxIndex.current = 0;

  // Пересобираем карту рендереров только при смене обработчика: при
  // стабильном identity react-markdown не перестраивает дерево лишний раз
  const components = useMemo<Components>(
    () => ({
      ...markdownComponents,
      // Чек-боксы чек-листов интерактивны: клик/Space (нативный input
      // даёт клавиатурный toggle из коробки) переключают маркер через
      // onToggleCheckbox(index). onChange не вызывается при рендере —
      // только по событию пользователя.
      input({ checked }) {
        const index = nextCheckboxIndex.current;
        nextCheckboxIndex.current += 1;
        return (
          <input
            type="checkbox"
            className="markdown__checkbox markdown__checkbox--interactive"
            checked={checked}
            onChange={() => onToggleCheckbox(index)}
          />
        );
      },
    }),
    [onToggleCheckbox],
  );

  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={markdownUrlTransform}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/**
 * Безопасно рендерит Markdown-текст (без сырого HTML).
 * Пустой текст (или только пробелы) — ничего не рендерит.
 * @param props.text описание задачи в разметке Markdown
 * @param props.onToggleCheckbox опциональный обработчик клика
 *   по чек-боксу чек-листа (index — порядковый номер в документе)
 * @returns блок .markdown с содержимым либо null для пустого текста
 */
export const MarkdownView = memo(function MarkdownView({
  text,
  onToggleCheckbox,
}: MarkdownViewProps) {
  if (text.trim() === '') {
    return null;
  }
  // Интерактивная ветка отделена от статичной: у предпросмотра в
  // форме задачи (onToggleCheckbox не передан) рендер чек-боксов
  // и мемоизация компонентов остаются прежними — выключенные
  // чек-боксы, никакой интерактивности в режиме «только посмотреть»
  if (onToggleCheckbox !== undefined) {
    return <InteractiveMarkdownView text={text} onToggleCheckbox={onToggleCheckbox} />;
  }
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={markdownComponents}
        urlTransform={markdownUrlTransform}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
// ============================================================
// [END: Безопасный рендер Markdown]
// ============================================================
