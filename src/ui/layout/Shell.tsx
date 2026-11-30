import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import './Shell.css';

/**
 * The app frame every era preset plugs into: a 100dvh column where the top bar and status bar
 * never scroll and only panes inside the body do.
 */
export function Shell({
  className,
  topBar,
  statusBar,
  look,
  children,
}: {
  className?: string;
  topBar: ReactNode;
  statusBar: ReactNode;
  /** When set, a full-screen look overlay is shown under the bars. */
  look?: ReactNode | ((top: number) => ReactNode);
  children: ReactNode;
}) {
  const barsRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    if (look) setTop(barsRef.current?.offsetHeight ?? 0);
  }, [look]);
  return (
    <div className={`game shell ${className ?? ''}`}>
      <div className="top-sticky" ref={barsRef}>
        {topBar}
        {statusBar}
      </div>
      {children}
      {typeof look === 'function' ? look(top) : look}
    </div>
  );
}
