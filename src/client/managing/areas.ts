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
    description: 'Work it does by itself at set times, in its own chats',
    undoNew: 'Undo deletes it, with that and the record of its runs.',
  },
  dots: {
    title: 'Other Dots and teams',
    description: 'Make, change, pause or delete Dots, and put them in teams',
    undoNew:
      'Undo takes it away again. A Dot stays under Deleted Dots for 30 days.',
  },
  connectors: {
    title: 'Connectors',
    description:
      'Ask you to add a service. You check its address and sign in yourself.',
    undoNew:
      'Undo deletes the connector with its sign-in or key, for every Dot that uses it.',
  },
};
