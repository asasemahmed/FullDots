import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import type {
  ApprovalMode,
  ConnectorToolInfo,
  ConnectorView,
  ToolOverride,
} from '../shared/types';
import {
  isRuleCategory,
  CONNECTOR_CATEGORIES,
  RULE_LABELS,
  type RuleCategory,
} from '../shared/rules';
import { ConnectorLogo } from './connector-logos';
import './dot-list.css';
import './dot-permissions.css';
import { connectorTitle } from '../shared/connector-presets';

export interface GrantInput {
  connectorId: string;
  /** '*' = every read-only tool; a list names tools explicitly. */
  tools: '*' | string[];
  overrides?: Record<string, ToolOverride>;
  /** "Treat as": tool name to the rule category the Dot's rules use for it. */
  categories?: Record<string, RuleCategory>;
}

export const WRITE_WARNING = 'This can change things outside FullDots';
export const DESTRUCTIVE_WARNING = 'These can delete or overwrite data';
export const NOT_CONNECTED_HINT = 'Not connected yet';
export const NO_CONNECTORS_HINT =
  'No connectors yet. Add one in Store → Connectors.';

/** Tool names a grant currently allows, given the connector's tool list. */
export function grantedNames(
  grant: GrantInput | undefined,
  tools: ConnectorToolInfo[],
): Set<string> {
  if (!grant) return new Set();
  if (grant.tools === '*')
    return new Set(tools.filter((tool) => tool.readOnly).map((t) => t.name));
  return new Set(grant.tools);
}

/** A grant for exactly these names: a set equal to the read-only tools collapses to `'*'`. */
function grantFromNames(
  grant: GrantInput,
  tools: ConnectorToolInfo[],
  next: Set<string>,
): GrantInput {
  const readOnly = tools.filter((item) => item.readOnly).map((t) => t.name);
  const onlyReadOnly =
    next.size === readOnly.length && readOnly.every((name) => next.has(name));
  return { ...grant, tools: onlyReadOnly ? '*' : [...next] };
}

/**
 * The grant after ticking or unticking one tool. Ticking a non-read-only tool
 * (or unticking a read-only one) turns `'*'` into an explicit list; a list that
 * equals exactly the read-only tools collapses back to `'*'`.
 */
export function toggleTool(
  grant: GrantInput,
  tools: ConnectorToolInfo[],
  tool: string,
  on: boolean,
): GrantInput {
  const next = grantedNames(grant, tools);
  if (on) next.add(tool);
  else next.delete(tool);
  return grantFromNames(grant, tools, next);
}

/** The grant with one tool pinned to a rule category, or back to automatic (`''`). */
export function setTreatAs(
  grant: GrantInput,
  tool: string,
  category: string,
): GrantInput {
  const next = { ...grant.categories };
  if (isRuleCategory(category)) next[tool] = category;
  else delete next[tool];
  const rest: GrantInput = { ...grant };
  delete rest.categories;
  return Object.keys(next).length ? { ...rest, categories: next } : rest;
}

/** The grant after ticking every read-only tool, keeping whatever else is ticked. */
export function selectAllReads(
  grant: GrantInput,
  tools: ConnectorToolInfo[],
): GrantInput {
  const next = grantedNames(grant, tools);
  for (const tool of tools) if (tool.readOnly) next.add(tool.name);
  return grantFromNames(grant, tools, next);
}

type ToolGroupKind = 'reads' | 'writes' | 'destructive';

const TOOL_GROUPS: {
  kind: ToolGroupKind;
  title: string;
  caption?: string;
}[] = [
  { kind: 'reads', title: 'Reads' },
  { kind: 'writes', title: 'Changes data', caption: WRITE_WARNING },
  { kind: 'destructive', title: 'Deletes', caption: DESTRUCTIVE_WARNING },
];

function toolKind(tool: ConnectorToolInfo): ToolGroupKind {
  if (tool.readOnly) return 'reads';
  return tool.destructive ? 'destructive' : 'writes';
}

function ToolGroup({
  kind,
  title,
  caption,
  tools,
  allTools,
  grant,
  names,
  onChange,
}: {
  kind: ToolGroupKind;
  title: string;
  caption?: string;
  tools: ConnectorToolInfo[];
  allTools: ConnectorToolInfo[];
  grant: GrantInput;
  names: Set<string>;
  onChange: (grant: GrantInput) => void;
}) {
  const headingId = useId();
  const chosen = tools.filter((tool) => names.has(tool.name)).length;
  return (
    <div
      className="dp-tool-group"
      role="group"
      aria-labelledby={headingId}
      data-kind={kind}
    >
      <div className="dp-tool-head">
        <span className="dot-row-title" id={headingId}>
          {title}
        </span>
        {caption && <span className="dp-tool-caption">{caption}</span>}
        {kind === 'reads' && chosen < tools.length && (
          <button
            type="button"
            className="dot-quiet"
            onClick={() => onChange(selectAllReads(grant, allTools))}
          >
            Select all reads
          </button>
        )}
        {chosen > 0 && (
          <span className="dp-treat-head" aria-hidden="true">
            Treat as
          </span>
        )}
      </div>
      {tools.map((tool) => (
        <div className="dp-tool-row" key={tool.toolName}>
          <label className="dp-tool" title={tool.description || undefined}>
            <input
              type="checkbox"
              className="dot-check"
              checked={names.has(tool.name)}
              onChange={(event) =>
                onChange(
                  toggleTool(grant, allTools, tool.name, event.target.checked),
                )
              }
            />
            <span className="dot-row-text">
              <code className="dot-cut">{tool.name}</code>
              {tool.description && (
                <span className="dot-row-help dot-cut">{tool.description}</span>
              )}
            </span>
          </label>
          {names.has(tool.name) && (
            <select
              className="dot-select"
              data-set={!!grant.categories?.[tool.name]}
              value={grant.categories?.[tool.name] ?? ''}
              aria-label={`Treat ${tool.name} as`}
              onChange={(event) =>
                onChange(setTreatAs(grant, tool.name, event.target.value))
              }
            >
              <option value="">Automatic</option>
              {CONNECTOR_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {RULE_LABELS[category]}
                </option>
              ))}
            </select>
          )}
        </div>
      ))}
    </div>
  );
}

export function DotConnectorGrants({
  connectors,
  value,
  onChange,
}: {
  connectors: ConnectorView[];
  value: GrantInput[];
  onChange: (value: GrantInput[]) => void;
}) {
  const enabled = connectors.filter((connector) => connector.enabled);
  if (!enabled.length)
    return (
      <p className="dot-list-note">
        {connectors.length === 0
          ? NO_CONNECTORS_HINT
          : 'All connectors are turned off. Turn one on in Store → Connectors.'}
      </p>
    );
  return (
    <ul className="dot-list dp-connectors" aria-label="Connectors">
      {enabled.map((connector) => (
        <ConnectorRow
          key={connector.id}
          connector={connector}
          grant={value.find((item) => item.connectorId === connector.id)}
          onReplace={(grant) =>
            onChange([
              ...value.filter((item) => item.connectorId !== connector.id),
              ...(grant ? [grant] : []),
            ])
          }
        />
      ))}
    </ul>
  );
}

function ConnectorRow({
  connector,
  grant,
  onReplace,
}: {
  connector: ConnectorView;
  grant: GrantInput | undefined;
  onReplace: (grant: GrantInput | undefined) => void;
}) {
  const uid = useId();
  const title = connectorTitle(connector);
  const connected = connector.status.state === 'connected';
  const { tools } = connector.status;
  const allowed = (given: GrantInput | undefined) => {
    const names = grantedNames(given, tools);
    return tools.filter((tool) => names.has(tool.name)).length;
  };
  /** It is on, and still the Dot can do nothing with it: the owner has to choose. */
  const needsTools = (given: GrantInput | undefined) =>
    !!given && connected && tools.length > 0 && allowed(given) === 0;
  // Kept apart from `needsTools`, so the list stays open after the first tick.
  const [open, setOpen] = useState(() => needsTools(grant));
  const names = grantedNames(grant, tools);
  const count = `${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}`;
  return (
    <li
      className="dp-connector"
      data-connector={connector.name}
      data-on={grant ? 'true' : 'false'}
    >
      <div className="dot-row dp-connector-row">
        <ConnectorLogo
          presetId={connector.presetId}
          name={connector.name}
          url={connector.url}
          transport={connector.transport}
          size={28}
        />
        <span className="dot-row-text">
          <span className="dot-row-title dot-cut">{title}</span>
          <span className="dot-row-help dot-cut" id={`${uid}-hint`}>
            {!connected
              ? NOT_CONNECTED_HINT
              : tools.length === 0
                ? 'No tools'
                : grant
                  ? `${allowed(grant)} of ${count}`
                  : count}
          </span>
        </span>
        {grant && connected && tools.length > 0 && (
          <button
            type="button"
            className="dot-quiet dp-choose"
            aria-expanded={open}
            aria-controls={open ? `${uid}-tools` : undefined}
            aria-label={`Choose tools for ${title}`}
            onClick={() => setOpen(!open)}
          >
            Choose tools
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
        <label className="dp-switch">
          <input
            type="checkbox"
            role="switch"
            className="dp-sr"
            checked={!!grant}
            aria-label={`Use ${title}`}
            aria-describedby={`${uid}-hint`}
            onChange={(event) => {
              const next: GrantInput | undefined = event.target.checked
                ? { connectorId: connector.id, tools: '*' }
                : undefined;
              setOpen(needsTools(next));
              onReplace(next);
            }}
          />
          <span className="dp-switch-track" aria-hidden="true" />
        </label>
      </div>
      {grant && connected && open && (
        <div className="dp-tools" id={`${uid}-tools`}>
          {TOOL_GROUPS.map((group) => {
            const groupTools = tools.filter(
              (tool) => toolKind(tool) === group.kind,
            );
            if (groupTools.length === 0) return null;
            return (
              <ToolGroup
                key={group.kind}
                {...group}
                tools={groupTools}
                allTools={tools}
                grant={grant}
                names={names}
                onChange={onReplace}
              />
            );
          })}
        </div>
      )}
    </li>
  );
}

const APPROVAL_OPTIONS: {
  value: ApprovalMode;
  title: string;
  description: string;
  recommended?: boolean;
}[] = [
  {
    value: 'sensitive',
    title: 'Ask before sensitive actions',
    description:
      'Paying, deleting, Send buttons and risky commands or tools wait for you',
    recommended: true,
  },
  {
    value: 'writes',
    title: 'Ask before any change',
    description: 'Anything that changes data waits for you',
  },
  {
    value: 'off',
    title: 'Never ask',
    description: 'Paying, deleting and changes in FullDots still wait for you',
  },
];

/** Full access is a choice beside the approval modes, and is stored apart from them. */
export interface FullAccessChoice {
  on: boolean;
  /** It was on when the form was opened. */
  saved: boolean;
  onChange: (on: boolean) => void;
  dotName: string;
  /** Why this Dot cannot have it. */
  blocked?: string;
  /** The names of the Dots that may hand it work without asking. */
  worksFor?: readonly string[];
}

const WITHOUT_ASKING = 'Without asking';
const FULL_ACCESS_TERMS: [string, string][] = [
  [
    'It can use',
    'All Spaces and connected services, the computer, coding agents, your memories and past chats.',
  ],
  [
    WITHOUT_ASKING,
    'Almost everything, also in its routines, Slack and Telegram. In your chats it makes and changes Dots and routines; you can undo that for 30 days.',
  ],
  [
    'Still asks before',
    'Paying, deleting, adding a connector, changing a Dot that may do as much or more, and what you set to ask. Also sending something out or changing FullDots once it has read a web page, an email or a file.',
  ],
  [
    'Good to know',
    'FullDots knows paying, deleting and sending by the names of buttons, tools and commands. A script or the full desktop can get around that. It does not check short texts and short web addresses.',
  ],
];
const NAMED_MAX = 3;
const list = new Intl.ListFormat('en', { type: 'conjunction' });

function FullAccessTerms({ worksFor = [] }: { worksFor?: readonly string[] }) {
  const others =
    worksFor.length > NAMED_MAX
      ? `${worksFor.length} other Dots`
      : list.format(worksFor);
  return (
    <dl className="dp-terms">
      {FULL_ACCESS_TERMS.map(([term, text]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>
            {term === WITHOUT_ASKING && others
              ? `${text} ${others} can hand it work, and it does all this for ${worksFor.length > 1 ? 'them' : others} too.`
              : text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ApprovalOption({
  name,
  value,
  title,
  description,
  recommended,
  selected,
  disabled = false,
  onChoose,
}: {
  name: string;
  value: string;
  title: string;
  description: string;
  recommended?: boolean;
  selected: boolean;
  disabled?: boolean;
  onChoose: () => void;
}) {
  const descId = `${name}-${value}-desc`;
  return (
    <label
      className="dot-row dp-option"
      data-selected={selected ? 'true' : 'false'}
      data-mode={value}
    >
      <input
        type="radio"
        className="dp-sr"
        name={name}
        value={value}
        checked={selected}
        disabled={disabled}
        aria-describedby={descId}
        onChange={onChoose}
      />
      <span className="dot-row-text">
        <span className="dot-row-title">
          {title}
          {recommended && <span className="dp-hint">Recommended</span>}
        </span>
        <span className="dot-row-help" id={descId}>
          {description}
        </span>
      </span>
      <span className="dp-radio" aria-hidden="true">
        <Check size={12} strokeWidth={3} />
      </span>
    </label>
  );
}

export function ApprovalModeField({
  value,
  onChange,
  full,
}: {
  value: ApprovalMode;
  onChange: (value: ApprovalMode) => void;
  full?: FullAccessChoice;
}) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const confirmId = `${uid}-confirm`;
  const [asking, setAsking] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLDivElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asking) {
      confirm.current?.focus({ preventScroll: true });
      field.current?.scrollIntoView({ block: 'nearest' });
    } else if (asked.current)
      // The button that was pressed is gone, and the focus with it.
      options.current?.querySelector<HTMLElement>('input:checked')?.focus();
    asked.current = asking;
  }, [asking]);
  const fullOn = !!full?.on && !full.blocked;
  return (
    <div
      className="dp-root"
      id="dot-approval-mode"
      ref={field}
      // Escape answers the question first: the page would close with the question still open on it.
      onKeyDown={(event) => {
        if (!asking || event.key !== 'Escape') return;
        event.preventDefault();
        setAsking(false);
      }}
    >
      <h3 className="dot-vh" id={labelId}>
        When should it ask you?
      </h3>
      <div
        className="dot-list"
        role="radiogroup"
        aria-labelledby={labelId}
        ref={options}
        // The question stands in place of the choices, so that its buttons are in view.
        hidden={asking}
      >
        {APPROVAL_OPTIONS.map((option) => (
          <ApprovalOption
            {...option}
            key={option.value}
            name={`${uid}-approval`}
            selected={!fullOn && option.value === value}
            onChoose={() => {
              setAsking(false);
              full?.onChange(false);
              onChange(option.value);
            }}
          />
        ))}
        {full && (
          <ApprovalOption
            name={`${uid}-approval`}
            value="full"
            title="Full access"
            description={
              full.blocked ??
              'It uses everything you have, and hardly ever asks'
            }
            selected={fullOn}
            disabled={!!full.blocked}
            // The choice counts only after the owner has read what it means.
            onChoose={() => setAsking(true)}
          />
        )}
      </div>
      {asking && full && (
        <div
          className="dp-confirm"
          role="group"
          aria-labelledby={confirmId}
          tabIndex={-1}
          ref={confirm}
        >
          <h4 id={confirmId}>Give {full.dotName} full access?</h4>
          <FullAccessTerms worksFor={full.worksFor} />
          <div className="dp-confirm-actions">
            <button
              type="button"
              className="dlg-btn dlg-primary"
              onClick={() => {
                setAsking(false);
                full.onChange(true);
              }}
            >
              Give full access
            </button>
            <button
              type="button"
              className="dlg-btn"
              onClick={() => setAsking(false)}
            >
              Not now
            </button>
          </div>
        </div>
      )}
      {!asking && fullOn && full && (
        <div className="dp-note" role="status">
          {full.saved ? (
            <details>
              <summary>What full access means</summary>
              <FullAccessTerms worksFor={full.worksFor} />
            </details>
          ) : (
            `${full.dotName} gets full access when you save`
          )}
        </div>
      )}
      {!asking && !fullOn && value === 'off' && (
        <p className="dp-warning" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>
            It will send and publish without asking. Passwords and codes, what
            you set to ask, and a first message to a Dot that is not its
            teammate still come to you.
          </span>
        </p>
      )}
    </div>
  );
}
