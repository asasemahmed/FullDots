// Whether the page a part of FullDots is on is the one on screen. The chat and the pages stay loaded
// behind it, and what they show or listen to over the whole window has to stop until then.
import { createContext, useContext } from 'react';

export const ShownContext = createContext(true);
export const useShown = () => useContext(ShownContext);
