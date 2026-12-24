/** One of the messages a group was made from. */
export interface RepeatedMessage {
  threadId: string;
  /** The title of the chat it began. */
  title: string;
  /** The start of the message. */
  text: string;
  at: number;
}

/** A request the owner has made in several chats. */
export interface RepeatedRequest {
  /** The one with the fewest details of its own, without what was pasted below it. */
  text: string;
  count: number;
  /** The newest first; not all of them when there are many. */
  messages: RepeatedMessage[];
}

export interface HandoverReport {
  /** How many chats were compared. */
  chats: number;
  requests: RepeatedRequest[];
}
