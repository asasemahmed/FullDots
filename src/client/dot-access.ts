// What a Dot can use now. With Full access that is everything, whatever its own settings say; a Dot that
// works through the owner's own agent has none of FullDots' tools, so there it changes nothing.
import type { Dot } from '../shared/types';

export const actsWithFullAccess = (
  dot: Pick<Dot, 'fullAccess' | 'agentEndpoint'>,
): boolean => !!dot.fullAccess && !dot.agentEndpoint;

export const mayUseSpace = (
  dot: Pick<Dot, 'fullAccess' | 'agentEndpoint' | 'spaceIds'>,
  spaceId: string,
): boolean => actsWithFullAccess(dot) || dot.spaceIds.includes(spaceId);
