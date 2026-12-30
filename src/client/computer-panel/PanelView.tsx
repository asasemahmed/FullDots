import { useEffect, useId, useRef, useState } from 'react';
import { Check, Minus, X } from 'lucide-react';
import type { Dot } from '../../shared/types';
import type {
  ComputerKind,
  ComputerPermissions,
  ComputerStatus,
} from '../../shared/computer-types';
import type { Frame } from '../computer-input';
import type { StreamPhase } from '../useComputerStream';
import '../computer-panel.css';
import { AddressBar } from './AddressBar';
import { ControlBar } from './ControlBar';
import { EmptyState } from './EmptyState';
import { FilesTool } from './FilesTool';
import { ToolTabs } from './ToolTabs';
import { PanelHeader, type Working } from './PanelHeader';
import { ReplayPanel } from './ReplayView';
import {
  ScreenBadge,
  ScreenStage,
  type PagePosition,
  type Snapshot,
} from './ScreenStage';
import { SettingsSheet, type SaveNote } from './SettingsSheet';
import { TakeoverBanner } from './TakeoverBanner';
import {
  ActivityTool,
  KeyboardTool,
  TerminalTool,
  type Act,
  type Blocked,
} from './Tools';
import {
  isUsable,
  panelPhase,
  readTool,
  TOOL_KEY,
  writeStored,
  type Activity,
  type PermissionKey,
} from './model';

export interface PanelActions {
  refresh: () => void;
  start: () => void;
  stop: () => void;
  /** Turns computer access on, then starts the computer unless it is already running. */
  enable: () => void;
  take: () => void;
  release: () => void;
  /** Turns down the Dot's request for help, so it carries on without it. */
  dismissHandoff: (id: string) => void;
  navigate: (url: string) => Promise<boolean>;
  act: Act;
  setPermission: (key: PermissionKey, value: boolean | ComputerKind) => void;
  retryStream: () => void;
  clickSnapshot: (point: { x: number; y: number }) => void;
  onPhase: (phase: StreamPhase) => void;
  onFrameSize: (size: Frame | undefined) => void;
}

export type PanelTab = 'live' | 'replay';

export interface PanelViewProps {
  dot: Dot;
  dots?: readonly Dot[];
  onSelectDot?: (id: string) => void;
  onClose?: () => void;
  /** The open conversation, whose browser steps the Replay tab shows. */
  threadId?: string;
  /** Opens on the Replay tab instead of the live screen. */
  initialView?: PanelTab;
  status?: ComputerStatus;
  /** Whether the first load failed, as opposed to still being under way. */
  loadFailed: boolean;
  error: string;
  onDismissError: () => void;
  busy: boolean;
  working?: Working;
  stream: StreamPhase;
  streamKey: number;
  snapshot?: Snapshot;
  snapshotError: string;
  page?: PagePosition;
  activity?: Activity;
  frameSize?: Frame;
  optimistic: Partial<ComputerPermissions>;
  notes: Partial<Record<PermissionKey, SaveNote>>;
  actions: PanelActions;
}

/**
 * The computer: who and whether it is on, the screen in its frame with the address above it and who
 * is driving below it, and beside it what was done, the files and a terminal. Everything here is drawn from props, so each state of the
 * panel can be rendered on its own.
 */
export function PanelView({
  dot,
  dots,
  onSelectDot,
  onClose,
  threadId,
  initialView = 'live',
  status,
  loadFailed,
  error,
  onDismissError,
  busy,
  working,
  stream,
  streamKey,
  snapshot,
  snapshotError,
  page,
  activity,
  frameSize,
  optimistic,
  notes,
  actions,
}: PanelViewProps) {
  const settingsId = useId();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tool, setTool] = useState(readTool);
  const [tab, setTab] = useState<PanelTab>(initialView);
  const tabsId = useId();
  const gear = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (settingsOpen) sheet.current?.focus();
    else if (wasOpen.current) gear.current?.focus();
    wasOpen.current = settingsOpen;
  }, [settingsOpen]);

  const phase = panelPhase(status, loadFailed);
  const usable = isUsable(status);
  const permissions = status?.permissions;
  const kind = permissions?.kind ?? 'browser';
  const isDesktop = kind === 'desktop';
  const screenAvailable =
    usable && (isDesktop ? !!permissions?.desktop : !!permissions?.browser);
  const browser = usable && !!permissions?.browser;
  const control = status?.control;
  const human = control?.holder === 'human' && !control.transitioning;
  const waiting: Working | undefined =
    working === 'take' || working === 'release'
      ? working
      : control?.transitioning
        ? control.holder === 'human'
          ? 'release'
          : 'take'
        : undefined;
  const handoff = status?.handoff;
  const needsYou = !!handoff && control?.holder !== 'human';
  const openSettings = () => setSettingsOpen(true);
  const blockedFor = (
    permission: 'files' | 'shell',
    thing: string,
  ): Blocked | undefined =>
    phase === 'disabled'
      ? {
          message: `Computer access is off, so ${thing} cannot be used.`,
          settings: true,
        }
      : !usable
        ? { message: `Start the computer to use ${thing}.`, settings: false }
        : !permissions?.[permission]
          ? {
              message:
                permission === 'shell'
                  ? 'The terminal is off. Turn on Shell in settings to run commands here.'
                  : 'Files are off. Turn them on in settings to use them here.',
              settings: true,
            }
          : undefined;

  const abilities = [
    {
      name: isDesktop ? 'Desktop' : 'Browser',
      on: isDesktop ? permissions?.desktop : permissions?.browser,
    },
    { name: 'Files', on: permissions?.files },
    { name: 'Terminal', on: permissions?.shell },
  ];

  return (
    <section
      className="cp-panel"
      aria-label={`${dot.name}'s computer`}
      aria-busy={busy}
    >
      <PanelHeader
        dot={dot}
        phase={phase}
        working={working}
        needsYou={needsYou && phase === 'running'}
        settingsOpen={settingsOpen}
        settingsDisabled={!status}
        settingsId={settingsId}
        gearRef={gear}
        onToggleSettings={() => setSettingsOpen(!settingsOpen)}
        onStop={actions.stop}
        onClose={onClose}
      />
      <div className="cp-body" hidden={settingsOpen}>
        <div className="cp-main">
          {phase === 'running' && screenAvailable && human && !waiting && (
            <TakeoverBanner
              dotId={dot.id}
              dotName={dot.name}
              reason={handoff?.reason}
              disabled={busy}
              onRelease={actions.release}
            />
          )}
          {error && phase !== 'unreachable' && (
            <div className="cp-alert" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="cp-icon-btn"
                aria-label="Dismiss message"
                onClick={onDismissError}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          {status?.configured && (
            <div
              className="cp-segments cp-view-tabs"
              role="tablist"
              aria-label="Screen"
              onKeyDown={(event) => {
                if (
                  !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next: PanelTab =
                  event.key === 'Home'
                    ? 'live'
                    : event.key === 'End'
                      ? 'replay'
                      : tab === 'live'
                        ? 'replay'
                        : 'live';
                setTab(next);
                document.getElementById(`${tabsId}-${next}`)?.focus();
              }}
            >
              {(['live', 'replay'] as const).map((name) => (
                <button
                  key={name}
                  id={`${tabsId}-${name}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === name}
                  aria-controls={`${tabsId}-${name}-panel`}
                  tabIndex={tab === name ? 0 : -1}
                  onClick={() => setTab(name)}
                >
                  {name === 'live' ? 'Live' : 'Replay'}
                </button>
              ))}
            </div>
          )}
          {status?.configured && tab === 'replay' && (
            <div
              id={`${tabsId}-replay-panel`}
              role="tabpanel"
              aria-labelledby={`${tabsId}-replay`}
            >
              <ReplayPanel
                dotId={dot.id}
                dotName={dot.name}
                threadId={threadId}
                onJumpToLive={() => setTab('live')}
                onOpenSettings={openSettings}
              />
            </div>
          )}
          <div
            className="cp-live"
            id={`${tabsId}-live-panel`}
            role={status?.configured ? 'tabpanel' : undefined}
            aria-labelledby={status?.configured ? `${tabsId}-live` : undefined}
            hidden={!!status?.configured && tab !== 'live'}
          >
            {phase === 'running' && status ? (
              <div className="cp-frame">
                {browser && (
                  <AddressBar
                    disabled={busy || human}
                    page={page}
                    placeholder={
                      human
                        ? `Hand back to ${dot.name} to open a page`
                        : 'Open a website'
                    }
                    onOpen={actions.navigate}
                  />
                )}
                <ScreenStage
                  dotId={dot.id}
                  dotName={dot.name}
                  screenAvailable={screenAvailable}
                  isDesktop={isDesktop}
                  browser={browser}
                  human={human}
                  typeChars={status.limits?.typeChars ?? 16_000}
                  streamKey={streamKey}
                  stream={stream}
                  snapshot={snapshot}
                  snapshotError={snapshotError}
                  busy={busy}
                  onPhase={actions.onPhase}
                  onFrameSize={actions.onFrameSize}
                  onRetryStream={actions.retryStream}
                  onClickSnapshot={actions.clickSnapshot}
                  onOpenSettings={openSettings}
                />
                {screenAvailable && (
                  <ControlBar
                    dotName={dot.name}
                    badge={<ScreenBadge stream={stream} snapshot={snapshot} />}
                    activity={activity}
                    human={human}
                    waiting={
                      waiting === 'take' || waiting === 'release'
                        ? waiting
                        : undefined
                    }
                    disabled={busy}
                    handoff={handoff}
                    onTake={actions.take}
                    onDismiss={
                      handoff
                        ? () => actions.dismissHandoff(handoff.id)
                        : undefined
                    }
                  />
                )}
              </div>
            ) : (
              <div className="cp-frame cp-frame-off">
                <EmptyState
                  phase={phase === 'running' ? 'loading' : phase}
                  dot={dot}
                  status={status}
                  error={error}
                  working={working}
                  onStart={actions.start}
                  onEnable={actions.enable}
                  onRetry={actions.refresh}
                />
                {(phase === 'stopped' || phase === 'disabled') && (
                  <div className="cp-abilities">
                    <ul aria-label={`What ${dot.name} may use here`}>
                      {abilities.map(({ name, on }) => (
                        <li key={name} data-on={!!on}>
                          {on ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <Minus size={13} aria-hidden="true" />
                          )}
                          {name} {on ? 'on' : 'off'}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="cp-link"
                      onClick={openSettings}
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        {status?.configured && (
          <ToolTabs
            tool={tool}
            onTool={(next) => {
              setTool(next);
              writeStored(TOOL_KEY, next);
            }}
            panels={{
              activity: (
                <ActivityTool dotName={dot.name} audit={status.audit} />
              ),
              files: (
                <FilesTool
                  blocked={blockedFor('files', 'files')}
                  busy={busy}
                  shown={tool === 'files' && !settingsOpen}
                  fileChars={status.limits?.fileChars ?? 100_000}
                  act={actions.act}
                  onOpenSettings={openSettings}
                />
              ),
              terminal: (
                <TerminalTool
                  dotName={dot.name}
                  blocked={blockedFor('shell', 'the terminal')}
                  busy={busy}
                  commandChars={status.limits?.commandChars ?? 8000}
                  act={actions.act}
                  onOpenSettings={openSettings}
                />
              ),
              keyboard: (
                <KeyboardTool
                  human={human && screenAvailable}
                  busy={busy}
                  dims={frameSize ?? snapshot}
                  typeChars={status.limits?.typeChars ?? 16_000}
                  act={actions.act}
                />
              ),
            }}
          />
        )}
      </div>
      {status && (
        <SettingsSheet
          id={settingsId}
          dot={dot}
          dots={dots}
          status={status}
          optimistic={optimistic}
          notes={notes}
          busy={busy}
          working={working}
          hidden={!settingsOpen}
          sheetRef={sheet}
          onSelectDot={onSelectDot}
          onSetPermission={actions.setPermission}
          onStart={actions.start}
          onStop={actions.stop}
          onClose={() => setSettingsOpen(false)}
          onServerChanged={actions.refresh}
        />
      )}
    </section>
  );
}
