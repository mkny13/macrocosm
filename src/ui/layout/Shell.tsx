import type { ReactNode } from 'react';
import './Shell.css';

/**
 * The app frame every era preset plugs into: a 100dvh column where the top bar and status bar
 * never scroll and only panes inside the body do.
 */
export function Shell({
  className,
  topBar,
  statusBar,
  children,
}: {
  className?: string;
  topBar: ReactNode;
  statusBar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`game shell ${className ?? ''}`}>
      <div className="top-sticky">
        {topBar}
        {statusBar}
      </div>
      {children}
    </div>
  );
}
