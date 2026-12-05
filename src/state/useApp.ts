import { create } from 'zustand'
import { createItemsSlice, type ItemsSlice } from './items'
import { createSaveSlice, type SaveSlice } from './save'
import { createSessionSlice, type SessionSlice } from './session'
import { createTreeSlice, type TreeSlice } from './tree'
import { createUiSlice, type UiSlice } from './ui'
import { createWorkspaceSlice, type WorkspaceSlice } from './workspace'

/** The whole app state: one store made of these slices (see each file for what it owns). */
export type State = WorkspaceSlice & TreeSlice & ItemsSlice & SessionSlice & SaveSlice & UiSlice

export const useApp = create<State>((set, get) => ({
  ...createWorkspaceSlice(set, get),
  ...createTreeSlice(set, get),
  ...createItemsSlice(set, get),
  ...createSessionSlice(set, get),
  ...createSaveSlice(set, get),
  ...createUiSlice(set),
}))
