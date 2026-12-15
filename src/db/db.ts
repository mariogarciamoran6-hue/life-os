import Dexie, { type Table } from 'dexie';
import type {
  Doc,
  Entry,
  Goal,
  Habit,
  HabitLog,
  Holding,
  LifeEvent,
  Project,
  Review,
  SavingsGoal,
  Setting,
  Snapshot,
  Task,
  Transaction,
  Capture,
  JournalEntry,
  AudioClip,
} from './types';

export class LifeOSDB extends Dexie {
  goals!: Table<Goal, string>;
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  events!: Table<LifeEvent, string>;
  projects!: Table<Project, string>;
  transactions!: Table<Transaction, string>;
  holdings!: Table<Holding, string>;
  savings!: Table<SavingsGoal, string>;
  entries!: Table<Entry, string>;
  docs!: Table<Doc, string>;
  reviews!: Table<Review, string>;
  settings!: Table<Setting, string>;
  snapshots!: Table<Snapshot, string>;
  captures!: Table<Capture, string>;
  journal!: Table<JournalEntry, string>;
  audio!: Table<AudioClip, string>;

  constructor(name = 'lifeos') {
    super(name);
    // Versión 1 del esquema. Para evolucionar: añadir this.version(2).stores({...}).upgrade(...)
    this.version(1).stores({
      goals: 'id, pillar, status, horizon, parentId, dueDate',
      tasks: 'id, date, done, pillar, goalId, projectId, topDate',
      habits: 'id, pillar, archived',
      habitLogs: 'id, habitId, date',
      events: 'id, date, pillar, kind',
      projects: 'id, status',
      transactions: 'id, date, type',
      holdings: 'id, kind',
      savings: 'id',
      entries: 'id, [pillar+kind], kind, parentId, date',
      docs: 'id',
      reviews: 'id, type, period, &[type+period]',
      settings: 'key',
      snapshots: 'id, createdAt',
    });
    // Versión 2: captura rápida (bandeja de entrada), diario y audios.
    this.version(2).stores({
      captures: 'id, status, receivedAt',
      journal: 'id, date, status',
      audio: 'id, createdAt',
    });
  }
}

export const db = new LifeOSDB();

/** Tablas incluidas en las copias de seguridad (todas menos las propias copias). */
export const DATA_TABLES = [
  'goals',
  'tasks',
  'habits',
  'habitLogs',
  'events',
  'projects',
  'transactions',
  'holdings',
  'savings',
  'entries',
  'docs',
  'reviews',
  'settings',
  'captures',
  'journal',
] as const;
// Los audios (tabla audio) no se incluyen en el JSON: son binarios y pueden ocupar mucho.

export type DataTable = (typeof DATA_TABLES)[number];
