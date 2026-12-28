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
};
