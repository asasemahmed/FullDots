import { momentText, turnMoments } from './chat-moments';
import { Fragment, type ReactNode } from 'react';
import { PhoneOff } from 'lucide-react';
import type { AssistantMessage, Message } from '@ag-ui/core';
import type { SetUpStart } from '../shared/managing';
import type { Approval, CallReceipt, Dot } from '../shared/types';
import { isVoiceReceiptPrompt } from '../shared/voice-receipt';
import { TURN_SOURCE_LABELS } from '../shared/step-label';
import { messageIn } from '../shared/writing';
import { ComputerActivity } from './ComputerActivity';
import { ApprovalCard, type DecideApproval } from './ApprovalCard';
import { ChooseCard } from './managing/ChooseCard';
import { ConnectCard } from './managing/ConnectCard';
import { SetUpCard } from './managing/SetUpCard';
import { FileCard, PageCard } from './FileCard';
import { Markdown } from './Markdown';
import { ReplyState } from './reply-parts/ReplyDrawing';
import { TurnSteps } from './thinking/TurnSteps';
import { PictureGallery } from './pictures/PictureGallery';
import { turnActivity } from './turn-activity';
import { AssumptionCard } from './assumptions/useAssumptions';
import { FirstTryCard } from './first-try/FirstTryCard';
import { ScheduleProposalCard } from './schedule/ScheduleProposalCard';
import { ReceiptList } from './receipt/ReceiptList';
import type { ChatReceipts } from './receipt/useReceipts';
import { describeComputerSteps } from './ComputerToolCard';
import {
  buildTranscriptItems,
  inOrder,
  toolResults,
  type PaneItem,
} from './chat-turns';
import { AddressedLine, AuthoredBubble } from './room/AuthorBubble';
import { EarlierAttempts } from './message-actions/EarlierAttempts';
import { foldRetries } from './message-actions/retries';
import type { BubbleInfo } from './message-actions/useMessageActions';
import { BandItem } from './lanes/BandItem';
import { BuiltFrom, DelegatedWork } from './lanes/DelegatedResults';
import { splitAttachments } from '../shared/attachments';
import { MessageAttachments } from './attachments/MessageAttachments';
import { AnsweringContext, type Answering } from './reply-parts/answering';
import { framed } from '../shared/reply-parts/as-text';
// These markers only control rendering; they do not confer trust or permissions.
export function isInternalVoiceReceipt(message: Message): boolean {
  return isVoiceReceiptPrompt(message);
}
function Receipt({ call }: { call: CallReceipt }) {
  return (
    <div className="call-receipt">
      <PhoneOff size={13} />
      <span>
        {call.status === 'failed'
          ? 'Call failed'
          : call.endedAt
            ? `${Math.round((call.endedAt - call.startedAt) / 1000)}s · Call ended`
            : 'Call in progress'}
      </span>
      {call.error && <small>{call.error}</small>}
    </div>
  );
}
/** A message to the Dot: its text, then the files attached to it. */
function OwnerMessage({ content }: { content: string }) {
  const { text, files } = splitAttachments(content);
  return (
    <>
      {text.trim() && <Markdown content={text} />}
      {files.length > 0 && <MessageAttachments files={files} />}
    </>
  );
}
function Bubble({
  role,
  content,
  messageId,
  actions,
  answering,
  state = '',
}: {
  role: string;
  content: string;
  messageId?: string;
  /** The reply being written, or the finished one at the end of the chat. */
  state?: 'is-streaming' | 'is-latest' | '';
  /** The message actions toolbar, shown on hover or keyboard focus. */
  actions?: ReactNode;
  /** How a question in it is answered. */
  answering?: Answering;
}) {
  return (
    <div
      className={`chat-bubble ${role} ${state}`.trimEnd()}
      data-message-id={messageId}
    >
      {role === 'user' ? (
        <OwnerMessage content={content} />
      ) : (
        <ReplyState value={state === 'is-streaming' ? 'writing' : 'done'}>
          <AnsweringContext value={answering}>
            <Markdown content={framed(content)} />
          </AnsweringContext>
        </ReplyState>
      )}
      {actions}
    </div>
  );
}
/**
 * Renders the visible conversation. Consecutive `computer_*` and `mcp__*` tool calls of a
 * turn collapse into one compact ComputerActivity block, placed before the
 * assistant's reply; every other tool call is rendered by `renderTools`.
 */
export function ChatTranscript({
  messages,
  calls,
  receipts,
  renderTools,
  allMessages,
  running = false,
  dotName = 'Your Dot',
  onViewComputer,
  onOpenItem,
  openerOf,
  onGrow,
  onTakeOver,
  approvals,
  onDecide,
  onTry,
  answering,
  group,
  bubbleActions,
  times,
  past = false,
}: {
  messages: Message[];
  calls: CallReceipt[];
  /** What each turn really did, by its reply. */
  receipts?: ChatReceipts;
  /** Renders the UI of non-computer tool calls (an assistant message holding only those calls). */
  renderTools?: (message: AssistantMessage) => ReactNode;
  /** The complete message list, used to find tool results. Defaults to `messages`. */
  allMessages?: Message[];
  /** A run is in progress, so the latest computer block may still be working. */
  running?: boolean;
  dotName?: string;
  /** Opens the computer side panel. */
  onViewComputer?: () => void;
  /** Shows a file or page a Dot saved beside the chat. */
  onOpenItem?: (item: PaneItem) => void;
  /** Opens a team or a Dot that was set up; undefined once it is gone. */
  openerOf?: (start: SetUpStart) => (() => void) | undefined;
  /** Something was added below the last reply. */
  onGrow?: () => void;
  /** Opens the computer side panel and takes control, from a handoff card. */
  onTakeOver?: () => Promise<void>;
  /** Live approval rows by id, for the status of each approval card. */
  approvals?: ReadonlyMap<string, Approval>;
  /** Answers a pending approval card. */
  onDecide?: DecideApproval;
  /** Sends the owner's own try to the Dot that asked for it. */
  onTry?: (text: string) => boolean;
  /** How the questions in a reply are answered. */
  answering?: (messageId: string, reply: string) => Answering;
  /** Group chat attribution: who wrote a reply, and the Dots owner messages were addressed to. */
  group?: {
    authorOf(messageId: string): Dot | undefined;
    dot(id: string): Dot | undefined;
  };
  /** The actions toolbar of each text bubble (pin, retry, branch, edit, copy). */
  bubbleActions?: (bubble: BubbleInfo) => ReactNode;
  /** When the message that began each turn was sent, by message id. */
  times?: ReadonlyMap<string, number>;
  /** An earlier attempt: its last reply is not the newest one of the chat. */
  past?: boolean;
}) {
  const all = allMessages ?? messages;
  const results = toolResults(all);
  // A retried message's earlier answers fold under it; nothing is dropped.
  const folded = foldRetries(messages);
  const items = buildTranscriptItems(folded.messages, calls, results, receipts);
  const lastActivity = items.findLastIndex((item) => item.kind === 'activity');
  const lastUser = items.findLastIndex(
    (item) =>
      item.kind === 'event' || (item.kind === 'bubble' && item.role === 'user'),
  );
  const lastReply = items.findLastIndex(
    (item) => item.kind === 'bubble' && item.role === 'assistant',
  );
  const lastSteps = items.findLastIndex((item) => item.kind === 'steps');
  const typing = running && turnActivity(all).kind === 'typing';
  // The reply that follows a "Delegated work" turn is built from those results.
  const builtFrom = new Map<number, string>();
  let delivered: string | undefined;
  items.forEach((item, index) => {
    if (item.kind === 'event')
      delivered = item.source === 'delegation' ? item.ref : undefined;
    else if (item.kind === 'bubble' && item.role === 'user')
      delivered = undefined;
    else if (item.kind === 'bubble' && delivered) {
      builtFrom.set(index, delivered);
      delivered = undefined;
    }
  });
  const moments = turnMoments(
    items.map((item) =>
      item.kind === 'event' || (item.kind === 'bubble' && item.role === 'user')
        ? times?.get(item.key.replace(/:text$/, ''))
        : undefined,
    ),
  );
  const draw = (item: (typeof items)[number], index: number): ReactNode => {
    switch (item.kind) {
      case 'receipt':
        return <Receipt key={item.key} call={item.call} />;
      case 'bubble': {
        const earlier = folded.earlier.get(item.messageId);
        const author =
          item.role === 'assistant'
            ? group?.authorOf(item.messageId)
            : undefined;
        const to = item.to ? group?.dot(item.to) : undefined;
        if (to && item.repeat)
          return <AddressedLine key={item.key} to={to} repeat />;
        const state =
          past || index !== lastReply || index < lastUser
            ? ''
            : typing
              ? 'is-streaming'
              : running
                ? ''
                : 'is-latest';
        const bubble = (
          <Bubble
            state={state}
            role={item.role}
            content={item.content}
            messageId={item.messageId}
            answering={
              item.role === 'assistant' && !past
                ? answering?.(item.messageId, item.content)
                : undefined
            }
            actions={
              state === 'is-streaming' ? undefined : bubbleActions?.(item)
            }
          />
        );
        return (
          <Fragment key={item.key}>
            {to && !author && <AddressedLine to={to} />}
            {author ? (
              <AuthoredBubble author={author}>{bubble}</AuthoredBubble>
            ) : (
              bubble
            )}
            {builtFrom.has(index) && (
              <BuiltFrom refId={builtFrom.get(index)!} />
            )}
            {earlier && (
              <EarlierAttempts count={earlier.length}>
                {earlier.map((attempt) => (
                  <ChatTranscript
                    key={attempt[0].id}
                    past
                    messages={attempt}
                    calls={[]}
                    receipts={receipts}
                    allMessages={allMessages ?? messages}
                    dotName={dotName}
                    renderTools={renderTools}
                    approvals={approvals}
                    bubbleActions={bubbleActions}
                    group={group}
                  />
                ))}
              </EarlierAttempts>
            )}
          </Fragment>
        );
      }
      case 'event': {
        const written =
          item.source === 'delegation' ? messageIn(item.content) : undefined;
        const line = (
          <div key={item.key} className="chat-event" data-source={item.source}>
            <span className="chat-event-label">
              {written
                ? `${written.from} wrote`
                : TURN_SOURCE_LABELS[item.source]}
            </span>
            <OwnerMessage content={written?.message ?? item.content} />
          </div>
        );
        // Teammates' results show as their cards, when the lanes know them.
        return item.source === 'delegation' && item.ref ? (
          <DelegatedWork key={item.key} refId={item.ref} fallback={line} />
        ) : (
          line
        );
      }
      case 'steps':
        return (
          <TurnSteps
            key={item.key}
            steps={inOrder(item.steps, all)}
            results={results}
            live={running && !typing && index === lastSteps && index > lastUser}
          />
        );
      case 'pictures':
        return item.pictures?.length || (running && !item.done) ? (
          <PictureGallery key={item.key} pictures={item.pictures} />
        ) : null;
      case 'band':
        return <BandItem key={item.key} calls={item.calls} results={results} />;
      case 'tools':
        return (
          <Fragment key={item.key}>{renderTools?.(item.message)}</Fragment>
        );
      case 'file':
        return <FileCard key={item.key} file={item.file} onOpen={onOpenItem} />;
      case 'page':
        return <PageCard key={item.key} page={item.page} onOpen={onOpenItem} />;
      case 'done':
        return <ReceiptList key={item.key} receipt={item.receipt} />;
      case 'assumptions':
        return (
          <AssumptionCard
            key={item.key}
            items={item.assumptions}
            dotName={dotName}
          />
        );
      case 'schedule':
        return <ScheduleProposalCard key={item.key} proposal={item.proposal} />;
      case 'connect':
        return <ConnectCard key={item.key} {...item.connector} />;
      case 'choose':
        return (
          <ChooseCard
            key={item.key}
            card={item.card}
            service={item.service}
            old={item.old}
            onShow={onGrow}
          />
        );
      case 'set-up': {
        const open = openerOf?.(item.start);
        return open ? (
          <SetUpCard
            key={item.key}
            start={item.start}
            onOpen={open}
            onShow={onGrow}
          />
        ) : null;
      }
      case 'try':
        return onTry && !running ? (
          <FirstTryCard key={item.key} topic={item.topic} onAnswer={onTry} />
        ) : null;
      case 'approval':
        return (
          <ApprovalCard
            key={item.key}
            result={item.result}
            approval={
              item.result.status === 'pending_approval'
                ? approvals?.get(item.result.approvalId)
                : undefined
            }
            onDecide={onDecide}
            onViewComputer={onViewComputer}
            onTakeOver={onTakeOver}
          />
        );
      case 'activity': {
        const live = running && index === lastActivity && index > lastUser;
        return (
          <ComputerActivity
            key={item.key}
            steps={describeComputerSteps(
              item.calls.map((call) => ({
                id: call.id,
                name: call.function.name,
                arguments: call.function.arguments,
              })),
              results,
              live,
            )}
            live={live}
            dotName={dotName}
            onViewLive={onViewComputer}
          />
        );
      }
    }
  };
  return items.map((item, index) => (
    <Fragment key={item.key}>
      {moments[index] !== undefined && (
        <time
          className="chat-moment"
          dateTime={new Date(moments[index]).toISOString()}
        >
          {momentText(moments[index])}
        </time>
      )}
      {draw(item, index)}
    </Fragment>
  ));
}
