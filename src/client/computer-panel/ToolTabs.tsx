import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { Activity, Folder, Keyboard, SquareTerminal } from 'lucide-react';
import { TOOLS, TOOL_LABELS, type Tool } from './model';

const ICONS = {
  activity: Activity,
  files: Folder,
  terminal: SquareTerminal,
  keyboard: Keyboard,
};

/**
 * Activity, files, terminal and precise controls, beside the screen or under it.
 *
 * Every panel stays mounted, only hidden, so a half-written command or file is still there when the
 * viewer comes back to it.
 */
export function ToolTabs({
  tool,
  panels,
  onTool,
}: {
  tool: Tool;
  panels: Record<Tool, ReactNode>;
  onTool: (tool: Tool) => void;
}) {
  const id = useId();
  const tabId = (name: Tool) => `${id}-tab-${name}`;
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    const index = TOOLS.indexOf(tool);
    let next: number | undefined;
    if (event.key in keys)
      next = (index + keys[event.key] + TOOLS.length) % TOOLS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TOOLS.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    const name = TOOLS[next];
    onTool(name);
    document.getElementById(tabId(name))?.focus();
  };
  return (
    <section className="cp-tools" aria-label="Tools">
      <div
        className="cp-tool-tabs"
        role="tablist"
        aria-label="Tools"
        onKeyDown={move}
      >
        {TOOLS.map((name) => {
          const Icon = ICONS[name];
          return (
            <button
              key={name}
              id={tabId(name)}
              type="button"
              role="tab"
              aria-selected={tool === name}
              aria-controls={`${id}-panel-${name}`}
              tabIndex={tool === name ? 0 : -1}
              onClick={() => onTool(name)}
            >
              <Icon size={14} aria-hidden="true" />
              {TOOL_LABELS[name]}
            </button>
          );
        })}
      </div>
      {TOOLS.map((name) => (
        <div
          key={name}
          id={`${id}-panel-${name}`}
          className="cp-tool-panel"
          role="tabpanel"
          aria-labelledby={tabId(name)}
          hidden={tool !== name}
        >
          {panels[name]}
        </div>
      ))}
    </section>
  );
}
