import type { ManageArea } from '../../shared/managing';

/** The switches of the Dot form, one for each part of FullDots a Dot may change. */
export const MANAGE_TEXT: Record<
  ManageArea,
  {
    title: string;
    description: string;
    /** What Undo does to something the Dot made and that was used since. */
    undoNew: string;
  }
> = {
  routines: {
    title: 'Routines',
    description:
      'Let it create, change, pause and delete the work it does by itself at set times, in its own chats.',
    undoNew: 'Undo deletes it, with that and the record of its runs.',
  },
  dots: {
    title: 'Other Dots and teams',
    description:
      'Let it make new Dots, change the role of a Dot, pause or delete Dots, and put them in teams. It cannot give a Dot apps, Spaces, a computer or more freedom.',
    undoNew:
      'Undo takes it away again. A Dot stays under Deleted Dots for 30 days.',
  },
  connectors: {
    title: 'Connectors',
    description:
      'Let it look for a service, such as Linear or Notion, and ask you to add it. You check the address, and sign in or paste the key yourself. It gets only what reads.',
    undoNew:
      'Undo deletes the connector with its sign-in or key, for every Dot that uses it.',
  },
};
