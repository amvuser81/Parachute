import {
  useRef,
  type ComponentType,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react';
import { appMeta, useDesktop } from '../lib/store';
import type { AppId, WindowState } from '../lib/types';
import Browser from '../apps/Browser';
import Files from '../apps/Files';
import Mail from '../apps/Mail';
import Messages from '../apps/Messages';
import Notes from '../apps/Notes';
import Photos from '../apps/Photos';
import SettingsApp from '../apps/Settings';

const VIEWS: Record<AppId, ComponentType> = {
  files: Files,
  notes: Notes,
  mail: Mail,
  photos: Photos,
  browser: Browser,
  messages: Messages,
  settings: SettingsApp,
};

export default function DeskWindow({ win }: { win: WindowState }) {
  const { moveWin, focusWin, closeWin, minimizeWin, toggleMax } = useDesktop();
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const View = VIEWS[win.app];

  const style: CSSProperties = win.max
    ? { left: 10, top: 40, width: 'calc(100% - 20px)', height: 'calc(100% - 128px)' }
    : { left: win.x, top: win.y, width: win.w, height: win.h };
  if (win.min) style.display = 'none';

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    focusWin(win.id);
    if (win.max) return;
    drag.current = { px: e.clientX, py: e.clientY, x: win.x, y: win.y };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture not available */
    }
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    moveWin(win.id, drag.current.x + (e.clientX - drag.current.px), drag.current.y + (e.clientY - drag.current.py));
  };

  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <section
      className="pa-window"
      data-pa={`win.${win.app}`}
      style={{ ...style, zIndex: win.z }}
      onPointerDown={() => focusWin(win.id)}
    >
      <header
        className="pa-titlebar"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => toggleMax(win.id)}
      >
        <div className="pa-lights">
          <button
            className="pa-light"
            data-kind="close"
            data-pa={`win.close.${win.app}`}
            title="Close"
            aria-label={`Close ${appMeta[win.app].name}`}
            onClick={(e) => {
              e.stopPropagation();
              closeWin(win.id);
            }}
          />
          <button
            className="pa-light"
            data-kind="min"
            data-pa={`win.min.${win.app}`}
            title="Minimize"
            aria-label={`Minimize ${appMeta[win.app].name}`}
            onClick={(e) => {
              e.stopPropagation();
              minimizeWin(win.id);
            }}
          />
          <button
            className="pa-light"
            data-kind="max"
            data-pa={`win.max.${win.app}`}
            title="Zoom"
            aria-label={`Zoom ${appMeta[win.app].name}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleMax(win.id);
            }}
          />
        </div>
        <span className="pa-win-title">{appMeta[win.app].name}</span>
      </header>
      <div className="pa-win-body">
        <View />
      </div>
    </section>
  );
}
