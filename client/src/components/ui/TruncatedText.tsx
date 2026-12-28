import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

/** Time to move the pointer from the text onto the tooltip. */
const CLOSE_DELAY_MS = 100;
/** Kept free between the tooltip and the edges of the window. */
const MARGIN = 16;
const MAX_WIDTH = 512;

interface Position {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Below the text or above it, whichever has more room, and always inside the window. */
function positionBy(element: HTMLElement): Position {
  const { left, top, bottom } = element.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const width = Math.min(MAX_WIDTH, clientWidth - 2 * MARGIN);
  const below = clientHeight - bottom;
  return {
    width,
    left: Math.max(MARGIN, Math.min(left, clientWidth - width - MARGIN)),
    ...(below >= top
      ? { top: bottom, maxHeight: below - MARGIN }
      : { bottom: clientHeight - top, maxHeight: top - MARGIN }),
  };
}

interface TruncatedTextProps {
  text: string | null;
  /** The class that cuts the text off. */
  className: string;
}

/**
 * Text that its style may cut off. Hovering over cut-off text shows all of it. The whole
 * text stays in the page, so the tooltip is hidden from screen readers.
 */
export function TruncatedText({ text, className }: TruncatedTextProps): ReactElement {
  const [position, setPosition] = useState<Position | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tooltip = useRef<HTMLDivElement>(null);

  const keep = useCallback((): void => clearTimeout(timer.current), []);
  const close = useCallback((): void => {
    keep();
    setPosition(null);
  }, [keep]);
  const closeSoon = (): void => {
    keep();
    timer.current = setTimeout(close, CLOSE_DELAY_MS);
  };

  useEffect(() => keep, [keep]);

  const open = position !== null;
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
      }
    };
    // The text moves away under a scroll, except one of the tooltip itself.
    const onScroll = (event: Event): void => {
      if (event.target !== tooltip.current) {
        close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  return (
    <>
      <div
        className={className}
        onMouseEnter={(event) => {
          keep();
          const element = event.currentTarget;
          if (element.scrollHeight > element.clientHeight) {
            setPosition(positionBy(element));
          }
        }}
        onMouseLeave={closeSoon}
      >
        {text}
      </div>
      {position &&
        text &&
        createPortal(
          <div
            ref={tooltip}
            className="tooltip"
            style={position}
            aria-hidden="true"
            onMouseEnter={keep}
            onMouseLeave={closeSoon}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
