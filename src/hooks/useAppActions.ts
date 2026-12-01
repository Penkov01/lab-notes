import { createContext, useContext } from 'react';
import type { Analyzer } from '../db/types';

export interface AppActions {
  addAnalyzer: () => void;
  editAnalyzer: (analyzer: Analyzer) => void;
  loadSample: () => Promise<void>;
}

export const AppActionsContext = createContext<AppActions>({
  addAnalyzer: () => {},
  editAnalyzer: () => {},
  loadSample: async () => {},
});

export const useAppActions = () => useContext(AppActionsContext);
