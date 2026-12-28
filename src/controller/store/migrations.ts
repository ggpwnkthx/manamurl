export type Migration = {
  to: number;
  statements: readonly string[];
};

export const MIGRATIONS: readonly Migration[] = [];
