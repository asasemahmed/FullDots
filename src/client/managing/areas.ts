import type { ManageArea } from '../../shared/managing';

/** The switches of the Dot form, one for each part of FullDots a Dot may change. */
export const MANAGE_TEXT: Record<
  ManageArea,
  { title: string; description: string }
> = {
  routines: {
    title: 'Routines',
    description:
      'Let it create, change, pause and delete the work it does by itself at set times, in its own chats.',
  },
};
