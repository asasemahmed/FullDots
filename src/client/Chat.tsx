import { useMessageTimes } from './chat-moments';
import { z } from 'zod';
import { PageReviewCard } from './PageReviewCard';
import { pageReviewSchema, pageReviewTool } from '../shared/page-review';
import { contextualMessage, type PageContext } from './page-context';
import { api } from './api';
import type { Page } from '../server/pages';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  CopilotChatToolCallsView,
  useRenderTool,
  useHumanInTheLoop,
  useAgent,
  useCopilotKit,
} from '@copilotkit/react-core/v2';
import { FilePlus, Clock3, Zap, Phone, PhoneOff } from 'lucide-react';
import { ChatTranscript, isInternalVoiceReceipt } from './ChatTranscript';
import { CodingProgress, useCodingProgress } from './CodingProgress';
import {
  addressedTo,
  approvalIds,
  handoffIds,
  pressedOn,
  toolResults,
  type PaneItem,
} from './chat-turns';
import type { SetUpStart } from '../shared/managing';
import type {
  Approval,
  CallReceipt,
  Conversation,
  Dot,
  Handoff,
} from '../shared/types';
import { Mascot, dotLook, dotPalette } from './Mascot';
import { activityText, turnActivity } from './turn-activity';
import { ChatSkeleton, WorkingLine } from './thinking/Thinking';
import { useVoice } from './useVoice';
import { CallView } from './CallView';
import {
  busyKind,
  threadRunningMessage,
  turnErrorMessage,
} from './chat-errors';
import { useGroupChat } from './room/useGroupChat';
import { useTeamChat } from './teams/useTeamChat';
import { Composer } from './composer/Composer';
import { DotNotesButton } from './DotNotes';
import { useAutoAttach } from './live-attach';
import { useShown } from './pages/shown';
import { pollInterval } from './live-refresh';
import { useLiveEvent, useLiveStatus } from './useLiveEvents';
import { takeOverHere } from './computer-panel/take-over';
import type { Message } from '@ag-ui/core';
import { useMessageActions } from './message-actions/useMessageActions';
import { ownerText, retryMessage, retryOf } from './message-actions/retries';
import {
  chatDraft,
  chatFiles,
  forgetUnsent,
  keepDraft,
  keepFiles,
  keepUnsent,
  returnDraft,
  returnUnsent,
} from './chat-drafts';
import { attachToMessage } from '../shared/attachments';
import { useAttachments } from './attachments/useAttachments';
import { queueMessage, type AnsweredReply } from './queue/queued-messages';
import { useQueue } from './queue/useQueue';
import { useBookmark } from './bookmark/useBookmark';
import { ChatSummaryNote } from './summary/ChatSummaryNote';
import { IMPORT_SOURCE_NAMES, importedFrom } from '../shared/chat-import';
import { mentionPlan } from './room/mentions';
import { LanesContext, useLanes } from './lanes/useLanes';
import {
  AssumptionsContext,
  useAssumptions,
} from './assumptions/useAssumptions';
import { useReceipts } from './receipt/useReceipts';
import { StopEverything } from './lanes/StopEverything';
import { answerBody } from './ApprovalCard';
import { TemporaryNote } from './dots/TemporaryNote';
import { isOwnAgentError } from './lanes/lane-model';
import { answerTo, openReply, type Answering } from './reply-parts/answering';
import { LiveComputer } from './live-computer/LiveComputer';
import { laneWork, screenWork } from './live-computer/live-work';
// These tools draw no UI of their own, so their arguments are not inspected.
const anyArguments = z.looseObject({});
/** How often a chat whose connection broke during a turn tries to come back. */
const RECONNECT_MS = 3000;
/** The code CopilotKit reports when a conversation could not be loaded. */
const CONNECT_FAILED = 'agent_connect_failed';
export function Chat({
  thread,
  dot,
  initialPrompt,
  onConsumed,
  voiceReady,
  calls,
  paused,
  onSaved,
  onSchedule,
  onTrigger,
  onComputer,
  onOpenItem,
  openerOf,
  dots,
  onOpenThread,
  onShow,
  onDeleteDot,
}: {
  thread: Conversation;
  dot: Dot;
  /** Every Dot, for @mentions and the group strip. */
  dots?: Dot[];
  initialPrompt?: string;
  onConsumed: () => void;
  voiceReady: boolean;
  calls: CallReceipt[];
  paused: boolean;
  onSaved: () => void;
  onSchedule: () => void;
  /** Adds a webhook or poll trigger that starts work in this conversation. */
  onTrigger?: () => void;
  /** Opens the computer page: this Dot's, or a teammate's with its own chat. */
  onComputer?: (dotId?: string, threadId?: string) => void;
  /** Shows a file or page a Dot saved beside the chat. */
  onOpenItem?: (item: PaneItem) => void;
  /** Opens a team or a Dot that was set up here; undefined once it is gone. */
  openerOf?: (start: SetUpStart) => (() => void) | undefined;
  /** Opens another conversation: a branch made from this one. */
  onOpenThread?: (id: string) => void;
  /** Brings this chat back from behind another page. */
  onShow?: () => void;
  onDeleteDot?: () => void;
}) {
  const { agent, isReady } = useAgent({
    agentId: `chat-${thread.id}`,
    runtimeAgentId: dot.id,
    threadId: thread.id,
  });
  const codingProgress = useCodingProgress(agent, thread.id);
  const { copilotkit } = useCopilotKit();
  const room = useGroupChat({
    threadId: thread.id,
    host: dot,
    dots: dots ?? [],
  });
  // Work lanes: the teammates working on this chat's hand-offs.
  const lanes = useLanes({
    threadId: thread.id,
    hostDot: dot,
    dots: dots ?? [dot],
    onOpenThread,
    onComputer,
  });
  const teamChat = useTeamChat({ thread, dots: dots ?? [] });
  const [pageContext, setPageContext] = useState<PageContext | null>();
  const [contextError, setContextError] = useState('');
  const [contextAttempt, setContextAttempt] = useState(0);
  const contextReady = pageContext !== undefined;
  useEffect(() => {
    let active = true;
    setPageContext(undefined);
    setContextError('');
    void api<PageContext | null>(
      `/conversations/${thread.id}/page-context`,
      'GET',
      undefined,
      AbortSignal.timeout(10000),
    )
      .then((page) => {
        if (active) setPageContext(page);
      })
      .catch(() => {
        if (active)
          setContextError(
            'Conversation context could not load. Retry before sending your message.',
          );
      });
    return () => {
      active = false;
    };
  }, [thread.id, contextAttempt]);
  // Opening another chat or the inbox removes this component; the draft waits for it to come back.
  const [draft, showDraft] = useState(() => chatDraft(thread.id));
  const setDraft = (text: string) => {
    keepDraft(thread.id, text);
    showDraft(text);
  };
  const attachments = useAttachments({
    dotId: dot.id,
    initial: chatFiles(thread.id),
    onChange: (files) => keepFiles(thread.id, files),
  });
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const voice = useVoice(thread.id, onSaved, agent.messages.at(-1)?.id);
  const sent = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const followOutput = useRef(true);
  // The reason a turn failed, as the server reported it (for example "401 API key expired.").
  const runError = useRef('');
  /** The owner ended this turn, so a missing reply is not a problem to report. */
  const stopped = useRef(false);
  const stopTurn = () => {
    stopped.current = true;
    copilotkit.stopAgent({ agent });
  };
  const connection = useRef({ attempt: 0, failed: false });
  /** A turn began here and has not said that it is over. */
  const unfinishedRun = useRef(false);
  /** The line to the server broke during a turn, which goes on there. */
  const [cutOff, setCutOff] = useState(false);
  useEffect(() => {
    const subscription = copilotkit.subscribe({
      // Lanes connect agents of their own; their errors are not this chat's.
      onError: (event) => {
        if (!isOwnAgentError(event, agent.agentId)) return;
        if (event.code === CONNECT_FAILED) connection.current.failed = true;
        setError(
          runError.current
            ? turnErrorMessage(runError.current)
            : /failed to fetch|networkerror/i.test(event.error.message)
              ? 'FullDots cannot be reached. A reply that was being written goes on there.'
              : event.error.message,
        );
      },
    });
    const events = agent.subscribe({
      // Connecting plays all stored turns again: an error counts only until a later turn begins.
      onRunStartedEvent: () => {
        runError.current = '';
        unfinishedRun.current = true;
        setError('');
      },
      onRunFinishedEvent: () => {
        unfinishedRun.current = false;
      },
      onRunErrorEvent: ({ event }) => {
        unfinishedRun.current = false;
        runError.current = event.message;
        setError(turnErrorMessage(event.message));
      },
    });
    return () => {
      subscription.unsubscribe();
      events.unsubscribe();
    };
  }, [agent, copilotkit]);
  /**
   * Loads the server's copy of the conversation. A failed connection does not reject, it only reports
   * an error, so what was on screen is put back then. After a good one, a message whose turn failed
   * and that the server never got goes back into the message box instead of disappearing.
   */
  const connect = async (shown: Message[] = []) => {
    const attempt = ++connection.current.attempt;
    connection.current.failed = false;
    await copilotkit.connectAgent({ agent });
    // A newer connection took over; it does the rest.
    if (attempt !== connection.current.attempt) return;
    if (connection.current.failed) {
      if (!agent.messages.length) agent.setMessages(shown);
      return;
    }
    const text = returnUnsent(thread.id, agent.messages);
    if (text === undefined) return;
    showDraft(text);
    attachments.set(chatFiles(thread.id));
    // The error was about that message, which is not in the transcript any more.
    setError('');
  };
  useEffect(() => {
    if (!isReady) return;
    let active = true;
    void connect()
      .then(() => {
        if (active) setLoaded(true);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : 'Conversation could not connect.',
          );
      });
    return () => {
      active = false;
    };
  }, [agent, copilotkit, isReady]);
  // Connecting replays the whole stored conversation, so start from an empty list
  // instead of appending the replayed text to the messages already on screen.
  const reconnect = () => {
    const shown = agent.messages;
    agent.setMessages([]);
    return connect(shown);
  };
  // A turn this page did not start (a resume, a schedule, another tab) streams in as it starts.
  const live = useLiveStatus();
  const attach = useAutoAttach({
    threadId: thread.id,
    agent,
    ready: loaded,
    running,
    reconnect,
  });
  /** A message can go to the Dot right now. */
  const idle =
    loaded &&
    contextReady &&
    !paused &&
    !running &&
    !room.threadBusy &&
    !room.dispatching;
  /** Runs the agent on the messages as they are: a new message, or the kept one after a refusal. */
  const runTurn = async () => {
    queue.hold(false);
    setError('');
    runError.current = '';
    stopped.current = false;
    unfinishedRun.current = false;
    setRunning(true);
    followOutput.current = true;
    attach.beginLocalRun();
    const asked = agent.messages.findLast((message) => message.role === 'user');
    try {
      const result = await copilotkit.runAgent({ agent });
      if (
        !(stopped.current && !runError.current) &&
        !result.newMessages.some((message) => message.role === 'assistant')
      )
        // Keep the server's reason when it sent one; it is more useful than a generic line.
        throw new Error(turnErrorMessage(runError.current));
      forgetUnsent(thread.id);
      onSaved();
    } catch (e) {
      // It may or may not have reached the server; the next connection tells.
      if (typeof asked?.content === 'string')
        keepUnsent(thread.id, { id: asked.id, text: ownerText(asked.content) });
      setError(
        e instanceof Error
          ? e.message
          : 'The turn failed. Your conversation remains saved.',
      );
    } finally {
      attach.endLocalRun();
      setRunning(false);
      if (unfinishedRun.current && !stopped.current) {
        attach.forgetOwnRuns();
        setError('');
        setCutOff(true);
      }
    }
  };
  useEffect(() => {
    if (!cutOff) return;
    let timer: ReturnType<typeof setTimeout>;
    const again = async () => {
      await reconnect().catch(() => (connection.current.failed = true));
      if (!connection.current.failed) return setCutOff(false);
      timer = setTimeout(again, RECONNECT_MS);
    };
    timer = setTimeout(again, 500);
    return () => clearTimeout(timer);
  }, [cutOff]);
  /**
   * `typed` is the message box, `first` the first message of a new chat, which never was in it, and
   * `queued` text that waited for a turn to end: the files in the box now are not part of that.
   * `reply` is the one that it answers by a click.
   */
  const send = async (
    text: string,
    from: 'typed' | 'first' | 'queued' = 'typed',
    reply?: AnsweredReply,
  ) => {
    const giveBackText = () => showDraft(returnDraft(thread.id, text));
    let files = from === 'queued' ? [] : attachments.files;
    if (!text.trim() && !files.length) return;
    if (!idle || attachments.uploading) {
      if (from === 'queued') giveBackText();
      return;
    }
    // The owner's own message is at the end, also when they read further up.
    followOutput.current = true;
    if (from === 'typed') setDraft('');
    let message = text;
    if (files.length) {
      const stored = await attachments.upload(thread.id);
      // Refused, or the owner went to another chat meanwhile: the message waits in its box.
      if (!stored || !open.current) {
        giveBackText();
        return;
      }
      files = chatFiles(thread.id);
      message = attachToMessage(text, stored);
      attachments.set([]);
    }
    const giveBack = () => {
      giveBackText();
      if (files.length) attachments.set(files);
    };
    if (reply) {
      // Something was written after the question while this answer waited.
      if (reply.id !== asking) return giveBackText();
      // It goes to the Dot that asked. A name with an @ in it is the Dot's word and calls nobody.
      const content = contextualMessage(text, pageContext);
      if (!reply.dotId) return ask(content, { pressed: reply.id });
      setAnswered({ to: reply.id, text });
      if ((await room.answer(content, reply.dotId, reply.id)) === 'failed')
        setAnswered(undefined);
      return;
    }
    // A Direct team chat sends the message to every member instead of the lead.
    if (teamChat.direct) {
      if (!(await teamChat.dispatch(message))) giveBack();
      return;
    }
    // A message that mentions other Dots goes to them, one turn each, after the owner's confirm.
    const content = contextualMessage(message, pageContext);
    const routed = await room.send(text, content);
    if (routed === 'cancelled') giveBack();
    if (routed !== 'host') return;
    await ask(content);
  };
  /** Adds the owner's message for the Dot of this chat and runs its turn. */
  const ask = async (content: string, metadata?: { pressed: string }) => {
    const id = crypto.randomUUID();
    stamp(id);
    agent.addMessage({
      id,
      role: 'user',
      content,
      ...(metadata ? { metadata } : {}),
    });
    await runTurn();
  };
  /** An answer on its way to a guest of this chat, until the server has it. */
  const [answered, setAnswered] = useState<{ to: string; text: string }>();
  useEffect(() => {
    // Also wait for a turn already running here: send() would drop the message.
    if (!idle) return;
    // Empty when the first message is only files, which wait in this chat's message box.
    if (initialPrompt !== undefined && !sent.current) {
      sent.current = true;
      onConsumed();
      void send(initialPrompt, 'first');
    }
  }, [idle, initialPrompt]);
  // The runtime streams a whole turn into one assistant message, so text and
  // tool calls grow without the message count changing. Keep the newest reply
  // in view while the reader is at the bottom, but never fight a scroll-up.
  const lastMessage = agent.messages.at(-1);
  const growth = `${lastMessage?.id}:${
    typeof lastMessage?.content === 'string' ? lastMessage.content.length : 0
  }:${lastMessage?.role === 'assistant' ? (lastMessage.toolCalls?.length ?? 0) : 0}:${agent.messages.length}`;
  // What the turn did comes after its reply, and makes the chat longer once more.
  const receipts = useReceipts(
    thread.id,
    running
      ? ''
      : (agent.messages.findLast((message) => message.role === 'assistant')
          ?.id ?? ''),
  );
  // Behind another page nothing scrolls: what was written meanwhile is caught up with here.
  const shown = useShown();
  const follow = () => {
    if (shown && followOutput.current)
      bottom.current?.scrollIntoView({ behavior: 'instant', block: 'end' });
  };
  // Also when a turn begins or ends: the line that says so comes and goes.
  useEffect(follow, [growth, shown, receipts, running]);
  useEffect(() => {
    if (paused && voice.status !== 'idle') void voice.end();
  }, [paused]);
  // Approval cards show the live state of their approval. Fetch once when the
  // transcript has any, and keep polling while one is still waiting for the owner.
  const [approvals, setApprovals] = useState<Map<string, Approval>>(
    () => new Map(),
  );
  // A card gets its fields and buttons only with its approval, which makes the chat longer.
  useEffect(follow, [approvals.size]);
  const askedIds = approvalIds(toolResults(agent.messages));
  const idsKey = askedIds.join(',');
  const refreshApprovals = useCallback(async () => {
    try {
      const data = await api<{ approvals: Approval[] }>(
        `/approvals?threadId=${encodeURIComponent(thread.id)}`,
      );
      setApprovals(new Map(data.approvals.map((row) => [row.id, row])));
    } catch {
      // The cards keep their last known state; the next poll retries.
    }
  }, [thread.id]);
  const waitingOnOwner = askedIds.some(
    (id) => (approvals.get(id)?.status ?? 'pending') === 'pending',
  );
  useEffect(() => {
    if (!idsKey) return;
    void refreshApprovals();
    if (!waitingOnOwner) return;
    const timer = setInterval(
      () => void refreshApprovals(),
      pollInterval(live),
    );
    return () => clearInterval(timer);
  }, [idsKey, waitingOnOwner, refreshApprovals, live]);
  // The owner's answers to the guesses shown under finished work.
  const assumptions = useAssumptions(
    thread.id,
    agent.messages
      .flatMap((message) =>
        message.role === 'assistant' ? (message.toolCalls ?? []) : [],
      )
      .filter((call) => call.function.name === 'list_assumptions')
      .map((call) => call.id)
      .join(),
    dot.id,
    (id) => dots?.find((item) => item.id === id)?.name,
  );
  const [times, stamp] = useMessageTimes(thread.id);
  useLiveEvent('approval.changed', (event) => {
    if (idsKey && event.threadId === thread.id) void refreshApprovals();
  });
  const decide = async (
    id: string,
    decision: 'approve' | 'deny',
    note?: string,
    leaveOut?: readonly string[],
  ) => {
    try {
      await api(
        `/approvals/${id}`,
        'POST',
        answerBody(decision, note, leaveOut),
      );
      // The server resumes the Dot in this conversation; reconnecting streams that turn live.
      // With the live feed open, its turn.started attaches instead.
      if (live !== 'open') {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await reconnect().catch((e: unknown) =>
          setError(
            e instanceof Error ? e.message : 'Conversation could not connect.',
          ),
        );
      }
    } finally {
      await refreshApprovals();
    }
  };
  // A "Your turn" card waits for the owner on the computer panel. When that handoff
  // finishes (control given back, or dismissed) the server resumes the Dot here, so
  // reconnect to stream the resumed turn.
  const latestHandoff = handoffIds(toolResults(agent.messages)).at(-1);
  const handoffWaiting = useRef(false);
  const handoffFor = useRef<string>(undefined);
  const pollHandoff = useRef<() => void>(undefined);
  const liveRef = useRef(live);
  liveRef.current = live;
  useEffect(() => {
    if (!latestHandoff) return;
    if (handoffFor.current !== latestHandoff) {
      handoffFor.current = latestHandoff;
      handoffWaiting.current = false;
    }
    let active = true;
    const poll = async () => {
      try {
        const data = await api<{ handoffs: Handoff[] }>(
          `/handoffs?status=waiting&dotId=${encodeURIComponent(dot.id)}`,
        );
        if (!active) return;
        const waiting = data.handoffs.some((row) => row.id === latestHandoff);
        if (handoffWaiting.current && !waiting && liveRef.current !== 'open') {
          await new Promise((resolve) => setTimeout(resolve, 400));
          if (active) await reconnect().catch(() => {});
        }
        handoffWaiting.current = waiting;
      } catch {
        // The next poll retries.
      }
    };
    void poll();
    pollHandoff.current = () => void poll();
    const timer = setInterval(() => void poll(), pollInterval(live));
    return () => {
      active = false;
      pollHandoff.current = undefined;
      clearInterval(timer);
    };
  }, [latestHandoff, dot.id, agent, copilotkit, live]);
  useLiveEvent('handoff.changed', (event) => {
    if (event.threadId === thread.id) pollHandoff.current?.();
  });
  const busy = busyKind(error);
  const busyWithOther = !!busy;
  /** Ends the turn in this chat, also one that another page or a schedule started. */
  const stop = async () => {
    if (running) stopTurn();
    else
      try {
        await room.stopThread();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not stop the turn.');
      }
  };
  // What the owner writes while a turn runs waits here and is sent when it ends.
  const queue = useQueue({
    threadId: thread.id,
    dotName: room.runningName || dot.name,
    // A chat opened during a turn finishes connecting when that turn ends.
    working: running || !!attach.remoteRunId || room.threadBusy || !loaded,
    free:
      idle &&
      !attach.remoteRunId &&
      !attachments.uploading &&
      // The first message of a new chat goes first, and a question about adding a Dot is open.
      (initialPrompt === undefined || sent.current) &&
      !room.dialog,
    paused,
    failed: !!error || !!room.error,
    waitingOnOwner,
    resuming: [...approvals.values()].some(
      (row) => row.decidedAt !== null && Date.now() - row.decidedAt < 10_000,
    ),
    mentions: (text) =>
      mentionPlan(text, dots ?? [], dot.id, []).targets.length > 0,
    deliver: (text, reply) => send(text, 'queued', reply),
    stop,
    onEdit: (text) => showDraft(returnDraft(thread.id, text)),
    focusBox: () => actions.composerRef.current?.focus(),
  });
  /** Not now, but the message can wait for the turn to end. Files cannot: they stay in the box. */
  const canQueue =
    !idle &&
    !paused &&
    !contextError &&
    !queue.full &&
    !attachments.files.length;
  // Stops the other turn, then sends the kept message once the Dot is free.
  const stopBackground = async () => {
    try {
      // In a group chat the other turn may be another Dot's, in this very chat.
      if (busy === 'thread') await room.stopThread(true);
      else await api(`/dots/${dot.id}/turn/stop`, 'POST', { goOnLater: true });
      setError('');
      setTimeout(() => void runTurn(), 800);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not stop the background work.',
      );
    }
  };
  useHumanInTheLoop(
    {
      name: pageReviewTool.name,
      description: pageReviewTool.description,
      parameters: pageReviewSchema,
      // Only this chat's agent: a lane's live view must not answer a teammate's review.
      agentId: agent.agentId,
      render: (props) => (
        <PageReviewCard {...props} threadId={thread.id} onSaved={onSaved} />
      ),
    },
    [thread.id, onSaved, agent.agentId],
  );
  // Computer calls are drawn by ChatTranscript as one compact activity block;
  // this keeps every other tool without its own renderer from being reported
  // as unrendered.
  useRenderTool({ name: '*', render: () => null }, []);
  // Approval and handoff requests are drawn by ChatTranscript as an owner card.
  useRenderTool(
    { name: 'request_approval', parameters: anyArguments, render: () => null },
    [],
  );
  useRenderTool(
    { name: 'request_handoff', parameters: anyArguments, render: () => null },
    [],
  );
  // This page's own turn, one it attached to, or the one that ran when the chat was opened: the first
  // connection ends with that turn.
  const working =
    running || !!attach.remoteRunId || (!loaded && room.serverBusy);
  const activity = turnActivity(agent.messages);
  // The small window of a screen: this turn's own, else a teammate's.
  const [hiddenScreen, setHiddenScreen] = useState<string>();
  const shownLane = useRef<string>(undefined);
  const teammateScreen = laneWork(lanes.value.lanes, shownLane.current);
  shownLane.current = teammateScreen?.key;
  const screen =
    (working
      ? screenWork(agent.messages, room.runningDotId ?? dot.id)
      : undefined) ?? teammateScreen;
  const workingName = (!running && room.runningName) || dot.name;
  const importSource = agent.messages
    .map((message) => importedFrom(message.id))
    .find(Boolean);
  const visible = agent.messages.filter(
    (message) =>
      !isInternalVoiceReceipt(message) &&
      ['user', 'assistant', 'reasoning'].includes(message.role) &&
      ((typeof message.content === 'string' && message.content.trim()) ||
        (message.role === 'assistant' && !!message.toolCalls?.length)),
  );
  // Retry sends the owner's message again as a new turn; the earlier answer stays (folded).
  const retry = (message: Message) => {
    if (working || !loaded || !contextReady || paused) return;
    followOutput.current = true;
    // In a group chat it was for one Dot, which may not be the host of the chat.
    const to = addressedTo(message);
    if (to && typeof message.content === 'string')
      return room.askAgain(
        message.content,
        to,
        retryOf(message) ?? message.id,
        pressedOn(message),
      );
    const id = crypto.randomUUID();
    stamp(id);
    agent.addMessage(retryMessage(message, id));
    void runTurn();
  };
  // A question in a reply is answered by a click while nothing was written after it.
  const asking = openReply(visible);
  const answering = (messageId: string, reply: string): Answering => {
    const answer =
      queue.items.find((item) => item.reply?.id === messageId)?.text ??
      answerTo(agent.messages, messageId) ??
      (answered?.to === messageId ? answered.text : undefined);
    const writer = room.writerOf(messageId);
    return {
      messageId,
      reply,
      // A Direct team chat has no single Dot that takes an answer.
      state:
        messageId !== asking || teamChat.direct || writer === null
          ? 'past'
          : working || !loaded || !writer
            ? 'soon'
            : 'open',
      ...(answer === undefined ? {} : { answer }),
      send: (text) => {
        const to = {
          id: messageId,
          ...(writer && writer !== dot.id ? { dotId: writer } : {}),
        };
        if (!idle || attachments.uploading) return queue.enqueue(text, to);
        void send(text, 'queued', to);
        return true;
      },
    };
  };
  const actions = useMessageActions({
    threadId: thread.id,
    messages: agent.messages,
    visible,
    dotName: dot.name,
    retryBlocked: working
      ? 'Wait for the reply to finish'
      : paused
        ? 'Paused'
        : !loaded || !contextReady
          ? 'Connecting…'
          : undefined,
    onRetry: retry,
    onOpenThread,
    onError: setError,
  });
  const bookmark = useBookmark({
    threadId: thread.id,
    dotName: dot.name,
    hasMessages: visible.length > 0,
    onError: setError,
    focusBox: () => actions.composerRef.current?.focus(),
  });
  const chat = (
    <div
      className="live-chat"
      style={{ '--chat-tint': dotPalette(dot).dark } as CSSProperties}
    >
      <header className="chat-persona">
        <Mascot
          identity={dot.id}
          {...dotLook(dot)}
          name={dot.name}
          small
          state={
            lanes.handingOff
              ? 'handing-off'
              : working
                ? activity.kind
                : paused
                  ? 'paused'
                  : 'idle'
          }
        />
        <div>
          <strong>{dot.name}</strong>
          <span>
            {paused
              ? dot.paused
                ? dot.temporary?.endedAt
                  ? 'Its job is over'
                  : 'Paused. Resume it from its menu in the sidebar.'
                : 'Paused'
              : working
                ? activityText(activity)
                : loaded && contextReady
                  ? 'Here with you'
                  : 'Connecting to your conversation…'}
          </span>
        </div>
        {room.strip}
        <div className="chat-persona-actions">
          <StopEverything lanes={lanes.value} running={lanes.running} />
          <button
            className="icon-button"
            aria-label="Save conversation as page"
            disabled={running}
            onClick={async () => {
              const title = window.prompt('Page title', thread.title);
              if (!title) return;
              try {
                const page = await api<Page>(
                  `/conversations/${thread.id}/page`,
                  'POST',
                  { title },
                );
                location.hash = `/spaces/${page.spaceId}/pages/${page.id}`;
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : 'Could not save conversation.',
                );
              }
            }}
          >
            <FilePlus size={18} />
          </button>
          <button
            className="icon-button"
            aria-label="Schedule a task in this conversation"
            onClick={onSchedule}
          >
            <Clock3 size={18} />
          </button>
          {bookmark.button}
          <DotNotesButton dot={dot} />
          {onTrigger && (
            <button
              className="icon-button"
              aria-label="Add a trigger to this conversation"
              title="Start work from a webhook or a connector"
              onClick={onTrigger}
            >
              <Zap size={18} />
            </button>
          )}
          <button
            className={`icon-button ${voice.status === 'active' ? 'on-call' : ''}`}
            aria-label={
              voice.status === 'idle' ? 'Start voice call' : 'End voice call'
            }
            title={
              voiceReady
                ? 'Talk with your Dot'
                : 'Voice setup requires VOICE_API_KEY and VOICE_MODEL'
            }
            disabled={!voiceReady || paused || !loaded || !contextReady}
            onClick={() =>
              voice.status === 'idle' ? void voice.start() : void voice.end()
            }
          >
            {voice.status === 'idle' ? (
              <Phone size={18} />
            ) : (
              <PhoneOff size={18} />
            )}
          </button>
        </div>
      </header>
      {teamChat.banner}
      {importSource && (
        <p className="imported-note">
          Imported from {IMPORT_SOURCE_NAMES[importSource]}. {dot.name} did not
          write the earlier replies and takes them as a record.
        </p>
      )}
      {pageContext && (
        <div className="page-chat-context">
          Working on{' '}
          <a href={`/#/spaces/${pageContext.spaceId}/pages/${pageContext.id}`}>
            {pageContext.title}
          </a>
        </div>
      )}
      {actions.pinnedBar}
      {bookmark.bar}
      <ChatSummaryNote threadId={thread.id} dotName={dot.name} />
      <div
        className="chat-transcript"
        onScroll={(event) => {
          const element = event.currentTarget;
          followOutput.current =
            element.scrollHeight - element.scrollTop - element.clientHeight <
            160;
        }}
      >
        {!visible.length &&
          !loaded &&
          !error &&
          initialPrompt === undefined && <ChatSkeleton />}
        {!visible.length && (loaded || initialPrompt !== undefined) && (
          <div className="chat-welcome">
            <span className="eyebrow">A LITTLE SPACE TO THINK</span>
            <h1>What’s on your mind?</h1>
            <p>{dot.instructions}</p>
            <p className="muted">
              Your conversation stays with this Dot, across text and calls.
            </p>
          </div>
        )}
        {dot.temporary?.endedAt && (
          <TemporaryNote dot={dot} onDelete={onDeleteDot} onChanged={onSaved} />
        )}
        {paused &&
          (initialPrompt || attachments.files.length > 0) &&
          initialPrompt !== undefined && (
            <p className="notice" role="status">
              Paused. Your message is waiting and will be sent from this chat
              once work resumes{initialPrompt ? `: “${initialPrompt}”` : '.'}
            </p>
          )}
        <LanesContext.Provider value={lanes.value}>
          <AssumptionsContext.Provider value={assumptions}>
            <ChatTranscript
              messages={visible}
              calls={calls}
              receipts={receipts}
              times={times}
              allMessages={agent.messages}
              running={working}
              dotName={dot.name}
              onViewComputer={
                onComputer &&
                (() =>
                  screen && screen.key === hiddenScreen
                    ? setHiddenScreen(undefined)
                    : onComputer())
              }
              onOpenItem={onOpenItem}
              openerOf={openerOf}
              onGrow={follow}
              onTakeOver={
                onComputer
                  ? () =>
                      takeOverHere({ dotId: dot.id, open: () => onComputer() })
                  : undefined
              }
              approvals={approvals}
              onDecide={decide}
              onTry={(text) => queueMessage(thread.id, text)}
              answering={answering}
              group={room.group}
              bubbleActions={actions.bubbleActions}
              renderTools={(message) => (
                <CopilotChatToolCallsView
                  message={message}
                  messages={agent.messages}
                />
              )}
            />
          </AssumptionsContext.Provider>
          <CodingProgress progress={codingProgress} />
        </LanesContext.Provider>
        {working && activity.kind !== 'typing' && (
          <WorkingLine
            label={
              activity.kind === 'using-tool'
                ? activityText(activity)
                : `${workingName} is thinking`
            }
          />
        )}
        {lanes.announcer}
        <div ref={bottom} />
      </div>
      {contextError && (
        <div className="chat-error" role="alert">
          <span>{contextError}</span>
          <button onClick={() => setContextAttempt((value) => value + 1)}>
            Retry context
          </button>
        </div>
      )}
      {(error || voice.error) && (
        <div className="chat-error" role="alert">
          <span>
            {busy === 'thread'
              ? threadRunningMessage(room.runningName)
              : error || voice.error}
          </span>
          {error && busyWithOther && (
            <>
              <button onClick={() => void runTurn()} disabled={running}>
                Send again
              </button>
              <button onClick={() => void stopBackground()} disabled={running}>
                Stop the other work and send
              </button>
            </>
          )}
          {error && !busyWithOther && (
            <button
              onClick={() => {
                setError('');
                void reconnect()
                  .then(() => setLoaded(true))
                  .catch((e) => setError(e.message));
              }}
            >
              Reconnect
            </button>
          )}
        </div>
      )}
      {room.error && (
        <div className="chat-error" role="alert">
          <span>
            {busyKind(room.error) === 'thread'
              ? threadRunningMessage(room.runningName)
              : room.error}
          </span>
          {room.hasPending && (
            <>
              <button onClick={room.retry} disabled={room.dispatching}>
                Send again
              </button>
              {busyKind(room.error) && (
                <button
                  onClick={() => void room.stopAndRetry()}
                  disabled={room.dispatching}
                >
                  Stop the other work and send
                </button>
              )}
            </>
          )}
          <button onClick={room.clearError}>Dismiss</button>
        </div>
      )}
      {room.dialog}
      <CallView
        key={voice.status === 'idle' ? 'idle' : 'call'}
        dot={dot}
        voice={voice}
        onShow={onShow}
      />
      {queue.list}
      <Composer
        mode="chat"
        label="Message your Dot"
        placeholder={teamChat.placeholder ?? `Message ${dot.name}…`}
        value={draft}
        onChange={setDraft}
        onSubmit={(text) => {
          if (idle) void send(text);
          else if (queue.enqueue(text)) setDraft('');
        }}
        canSubmit={idle || canQueue}
        triggers={[room.mentionTrigger]}
        submitLabel={idle ? 'Send message' : 'Queue message'}
        running={working}
        onStop={() => {
          queue.hold(true);
          void stop();
        }}
        textareaRef={actions.composerRef}
        attachments={attachments}
        sourceLink
        note={
          !idle && !paused && attachments.files.length > 0
            ? 'Files can be sent when the reply is finished.'
            : voiceReady
              ? 'Text and voice, one conversation.'
              : 'Text is ready. Voice needs separate server configuration.'
        }
      />
    </div>
  );
  // A page's own chat has no computer page to open, and no room for a window.
  if (!onComputer) return chat;
  return (
    <div className="chat-with-screen">
      {chat}
      {shown && (
        <LiveComputer
          work={screen}
          dots={dots ?? [dot]}
          hidden={hiddenScreen}
          onHide={setHiddenScreen}
          onOpen={(work) => onComputer(work.dotId, work.threadId)}
          onTakeOver={(work) =>
            void takeOverHere({
              dotId: work.dotId,
              open: () => onComputer(work.dotId, work.threadId),
            }).catch((e) =>
              setError(
                e instanceof Error ? e.message : 'Could not take control.',
              ),
            )
          }
        />
      )}
    </div>
  );
}
