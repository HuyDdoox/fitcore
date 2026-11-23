'use client';

import { create } from 'zustand';

interface AdminBranchState {
  selectedBranchId: string;
  setSelectedBranchId: (branchId: string) => void;
}

export const useAdminBranchStore = create<AdminBranchState>((set) => ({
  selectedBranchId: 'ALL',
  setSelectedBranchId: (selectedBranchId) => set({ selectedBranchId }),
}));
