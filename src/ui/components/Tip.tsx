import {
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import { useCallback, useId, useState } from 'react';
import './Tip.css';

/** A reusable tooltip: wraps a trigger in a button, shows a popover on hover/focus/tap.
 *
 * Stays inside the viewport (constrained to ~320px max width). Dismiss on Escape,
 * outside tap, or scroll. Keyboard-focusable trigger.
 */
export function Tip({
  children,
  content,
  disabled = false,
}: {
  children: React.ReactNode;
  content: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const tooltipId = `tip-${id}`;
  const describedById = open ? tooltipId : undefined;

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'top',
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const hover = useHover(context, { mouseOnly: true });
  const focus = useFocus(context);
  const click = useClick(context);
  const dismiss = useDismiss(context, {
    outsidePress: true,
    ancestorScroll: true,
  });

  const {
    getReferenceProps: getInteractionReferenceProps,
    getFloatingProps: getInteractionFloatingProps,
  } = useInteractions([hover, focus, click, dismiss]);

  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false);
  }, []);

  const triggerProps = {
    ...getInteractionReferenceProps(),
    onKeyDown,
    'aria-describedby': describedById,
    type: 'button' as const,
    className: 'tip-trigger',
    disabled,
  };

  if (!open) {
    return (
      <button ref={refs.setReference} {...triggerProps}>
        {children}
      </button>
    );
  }

  return (
    <>
      <button ref={refs.setReference} {...triggerProps}>
        {children}
      </button>
      <div
        ref={refs.setFloating}
        style={floatingStyles}
        {...getInteractionFloatingProps()}
        role="tooltip"
        id={tooltipId}
        className="tip-popover"
      >
        {content}
      </div>
    </>
  );
}
